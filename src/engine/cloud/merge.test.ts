import { afterEach, describe, expect, it } from "vitest";
import { readProfileText, selectProfile, writeProfileText } from "../profileStorage";
import { defaultProgress, PROGRESS_KEY, withGameResult } from "../storage";
import { combineSave } from "./merge";

afterEach(() => {
  selectProfile(undefined);
  localStorage.clear();
});

describe("cloud save boundaries", () => {
  it("keeps guest and account saves private on the same browser", () => {
    writeProfileText(PROGRESS_KEY, "guest");
    selectProfile("first");
    expect(readProfileText(PROGRESS_KEY)).toBeNull();
    writeProfileText(PROGRESS_KEY, "first");
    selectProfile("second");
    expect(readProfileText(PROGRESS_KEY)).toBeNull();
    selectProfile(undefined);
    expect(readProfileText(PROGRESS_KEY)).toBe("guest");
    selectProfile("first");
    expect(readProfileText(PROGRESS_KEY)).toBe("first");
  });

  it("counts both device wins when they started from the same save", () => {
    const finish = (score: number) => ({ gameId: "pong", difficulty: "normal" as const, score, won: true });
    const base = withGameResult(defaultProgress, finish(10));
    const local = withGameResult(base, finish(120));
    const remote = withGameResult(base, finish(100));

    const both = JSON.parse(combineSave(PROGRESS_KEY, JSON.stringify(local), JSON.stringify(remote), JSON.stringify(base)));
    expect(both.ebtBucks).toBe(3);
    expect(both.stats.pong).toMatchObject({ plays: 3, wins: 3, totalScore: 230 });
    expect(both.highScores.pong.normal).toBe(120);
    const matchingScores = JSON.parse(combineSave(PROGRESS_KEY, JSON.stringify(local), JSON.stringify(local), JSON.stringify(base)));
    expect(matchingScores.stats.pong).toMatchObject({ plays: 3, wins: 3, totalScore: 250 });
  });

  it("keeps the faster course ghost during a concurrent upload", () => {
    const key = "apex:best:solstice-2";
    const fast = JSON.stringify({ time: 82, carId: "vento-gt", frames: [[0, 1, 2, 3, 4]] });
    const slow = JSON.stringify({ time: 90, carId: "ridge-rs", frames: [] });

    expect(combineSave(key, fast, slow)).toBe(fast);
    expect(combineSave(key, slow, fast)).toBe(fast);
  });
});
