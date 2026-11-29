import { TRACK_LENGTH, TRACK_VERSION } from "./track";
import { apexCars, DEFAULT_CAR_ID, getApexCar } from "./vehicles";
import { readProfileText, writeProfileText } from "../../engine/profileStorage";
import type { ApexCarId } from "./vehicles";
export type GhostFrame = [number, number, number, number, number];
export interface BestRun {
  time: number;
  frames: GhostFrame[];
  carId?: ApexCarId;
}
export interface RaceState {
  length: number;
  time: number;
  distance: number;
  lastProgress: number;
  checkpoint: number;
  splits: number[];
  finished: boolean;
  topSpeed: number;
  resets: number;
}
export const createRace = (length = TRACK_LENGTH): RaceState => ({
  length,
  time: 0,
  distance: 0,
  lastProgress: 0,
  checkpoint: 0,
  splits: [],
  finished: false,
  topSpeed: 0,
  resets: 0,
});
export function advanceRace(
  r: RaceState,
  progress: number,
  lateral: number,
  dt: number,
  speed: number,
): boolean {
  if (r.finished) return false;
  r.time += dt;
  r.topSpeed = Math.max(r.topSpeed, Math.abs(speed) * 3.6);
  let delta = progress - r.lastProgress;
  if (delta < -0.5) delta++;
  if (delta > 0.5) delta--;
  r.lastProgress = progress;
  // Reject teleports and require all eight sectors in order, including start/finish.
  if (Math.abs(delta) < 0.025) r.distance += delta * r.length;
  if (
    r.distance >= ((r.checkpoint + 1) * r.length) / 8 &&
    Math.abs(lateral) < 6.8
  ) {
    r.splits.push(r.time);
    r.checkpoint++;
    if (r.checkpoint === 8) r.finished = true;
    return true;
  }
  return false;
}
export function resetRacePosition(r: RaceState): number {
  const progress = r.checkpoint / 8;
  r.time += 3;
  r.resets++;
  r.distance = progress * r.length;
  r.lastProgress = progress;
  return progress;
}
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return "—:——.———";
  const ms = Math.floor(Math.max(0, seconds) * 1000);
  return `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}
export const bestRunKey = (version: string) => `apex:best:${version}`;

export function parseBest(raw: string | null): BestRun | null {
  try {
    const value = JSON.parse(raw ?? "null") as BestRun | null;
    if (
      !value ||
      !Number.isFinite(value.time) ||
      value.time <= 0 ||
      !Array.isArray(value.frames) ||
      value.frames.length > 18000
    )
      return null;
    if (
      !value.frames.every(
        (f, i) =>
          Array.isArray(f) &&
          f.length === 5 &&
          f.every(Number.isFinite) &&
          (i === 0 || f[0] > value.frames[i - 1][0]),
      )
    )
      return null;
    return { time: value.time, frames: value.frames, carId: getApexCar(value.carId).id };
  } catch {
    return null;
  }
}
export function readCourseBest(version: string, read: (key: string) => string | null): BestRun | null {
  let best = parseBest(read(bestRunKey(version)));
  for (const difficulty of ["normal", "easy", "hard"]) {
    const previous = `apex:${version}:${difficulty}`;
    for (const { id } of apexCars) {
      const run = parseBest(read(id === DEFAULT_CAR_ID ? previous : `${previous}:${id}`));
      if (run && (!best || run.time < best.time)) best = { ...run, carId: id };
    }
  }
  return best;
}

export function loadBest(version: string = TRACK_VERSION): BestRun | null {
  try {
    return readCourseBest(version, readProfileText);
  } catch {
    return null;
  }
}

export function saveBest(run: BestRun, version: string = TRACK_VERSION): boolean {
  try {
    const previous = loadBest(version);
    if (!previous || run.time < previous.time) writeProfileText(bestRunKey(version), JSON.stringify(run));
    return true;
  } catch {
    return false;
  }
}
