import { describe, expect, it } from "vitest";
import { Scene } from "three";
import { act, advance, DAY, encode, MAX_LEVEL, newFarm, restore, saleRate, type Farm } from "./farm";
import { fishSchools } from "./carpModels";
import { fishCount, fishYield, nextOxygen, waterCondition } from "./oxygen";

describe("pond school and oxygen", () => {
  it("follows real actions, resumes a lesson and lets returning farmers skip the purchase", () => {
    const start = newFarm();
    let f = act(start, { type: "feed" });
    expect(f.lesson).toBe(0);
    f = act(f, { type: "mix" });
    expect(f.lesson).toBe(1);
    expect(act(f, { type: "feed" })).toBe(f);
    f = act(advance(f, 12), { type: "feed" });
    expect(restore(encode(f, 10), 10).farm.lesson).toBe(2);
    f = act(f, { type: "ship" });
    f = act(f, { type: "sample" });
    expect(f.lesson).toBe(4);
    f = act(f, { type: "buy", index: 1 });
    f = act(f, { type: "catch", serial: 0, perfect: false });
    expect(f.lesson).toBe(6);
    expect(act(f, { type: "guide", open: true }).coins).toBe(f.coins);
    expect(act({ ...f, lesson: 3 }, { type: "sample" }).lesson).toBe(5);
    expect(act(start, { type: "guide", open: false }).lesson).toBe(6);
  });
  it("migrates pre-school farms with their fish, money and journal intact", () => {
    const f = act(newFarm(), { type: "buy", index: 1 });
    const saved = JSON.parse(encode(f, 1));
    delete saved.farm.lesson;
    delete saved.farm.mixCooldown;
    expect(restore(JSON.stringify(saved), 1).farm).toEqual(f);
    expect(restore(encode({ ...f, oxygen: 141 }, 1), 1).farm.oxygen).toBe(141);
  });
  it("loses fish income at both extremes, while eggs still sell; manual mixing recovers on either side", () => {
    const f = newFarm();
    for (const o of [20, 40, 136, 145]) {
      const crisis = { ...f, oxygen: o };
      expect(saleRate(crisis)).toBe(0);
      expect(act(crisis, { type: "feed" })).toBe(crisis);
      expect(saleRate({ ...crisis, levels: { ...f.levels, ducks: 1 } })).toBe(6);
      const stirred = act(crisis, { type: "mix" });
      expect(fishYield(stirred.oxygen)).toBeGreaterThan(0);
      expect(act(stirred, { type: "mix" })).toBe(stirred);
      expect(advance(stirred, 10).mixCooldown).toBe(0);
    }
    expect(fishYield(56)).toBe(0.5);
    expect(fishYield(120)).toBe(0.5);
    for (const o of [72, 88, 104]) expect(fishYield(o)).toBe(1);
    expect(waterCondition(138)).toBe("Stressed");
  });
  it("produces bloom spikes and dawn crashes during play; wheel, dredging and manure change the outcome", () => {
    const f = newFarm();
    Object.assign(f.levels, { grass: 5, silver: 1, bighead: 1, common: 1, ducks: 5 });
    f.manure = 2;
    function extremes(start: Farm) {
      let pond = start;
      let min = Infinity,
        max = 0;
      for (let i = 0; i < DAY * 4; i++) {
        pond = advance(pond, 1);
        if (i >= DAY) {
          min = Math.min(min, pond.oxygen);
          max = Math.max(max, pond.oxygen);
        }
      }
      return { min, max };
    }
    const neglected = extremes(f);
    expect(neglected.min).toBeLessThan(40);
    expect(neglected.max).toBeGreaterThan(136);
    const managed = extremes({ ...f, levels: { ...f.levels, wheel: 3 } });
    expect(managed.min).toBeGreaterThan(60);
    expect(managed.max).toBeLessThan(120);
    expect(extremes(act(f, { type: "manure", value: 0 })).max).toBeLessThan(120);
    const muddy = { ...f, silt: 100 };
    expect(nextOxygen(act(muddy, { type: "dredge" }), true, false)).toBeGreaterThan(
      nextOxygen(muddy, true, false),
    );
    expect(advance(advance(f, 83), 271)).toEqual(advance(f, 354));
  });
  it("allocates one body and tail slot per species level, with twenty fish at full stock", () => {
    const f = newFarm();
    expect(fishCount(f)).toBe(1);
    for (const { id, body, tail } of fishSchools(new Scene())) {
      expect(body.instanceMatrix.count).toBe(MAX_LEVEL);
      expect(tail.instanceMatrix.count).toBe(MAX_LEVEL);
      f.levels[id] = MAX_LEVEL;
      body.geometry.dispose();
      tail.geometry.dispose();
      body.dispose();
      tail.dispose();
      body.material.dispose();
    }
    expect(fishCount(f)).toBe(20);
  });
});
