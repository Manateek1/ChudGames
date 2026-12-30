import { activeProfile, readProfileText, writeProfileText } from "../../engine/profileStorage";
import type { Empire, Passage, Quality } from "./empire";
import { assignments, contracts, graphics, names, settle, skills } from "./empire";
import { inland, locations, ships, roadCars, outfits, type Point } from "./world";
import { PIRATES_KEY, PIRATES_GRAPHICS, describeEmpire } from "./keys";

export function readQuality(): Quality {
  try {
    const value = localStorage.getItem(PIRATES_GRAPHICS);
    return graphics.find((g) => g === value) ?? "Auto";
  } catch {
    return "Auto";
  }
}
export function saveQuality(q: Quality) {
  try {
    localStorage.setItem(PIRATES_GRAPHICS, q);
  } catch {
    /* Device storage is optional. */
  }
}
const finitePoint = (p: Point) => Number.isFinite(p?.x) && Number.isFinite(p?.z);
function validPassage(state: Passage) {
  const { climb, chosen, target } = state;
  return (
    [
      state.heading,
      state.pitch,
      state.freeLook,
      state.jumpLock,
      state.jumpSpeed,
      state.lastHit,
      state.lastShot,
    ].every(Number.isFinite) &&
    finitePoint(state.drift) &&
    Number.isInteger(chosen) &&
    chosen >= -2 &&
    chosen < locations.length &&
    (target === null || (finitePoint(target) && inland(target))) &&
    (climb === null ||
      (Number.isInteger(climb?.id) &&
        climb.id >= -1 &&
        climb.id < ships.length &&
        finitePoint(climb.from) &&
        finitePoint(climb.offset) &&
        Number.isFinite(climb.y) &&
        Number.isFinite(climb.elapsed) &&
        climb.elapsed >= 0 &&
        climb.elapsed < 0.48))
  );
}
export function decode(raw: string | null): Empire | null {
  if (!raw || !describeEmpire(raw)) return null;
  try {
    const s: Empire = JSON.parse(raw),
      p = s.player;
    if (
      !p ||
      !s.boat ||
      !s.air ||
      !outfits[s.outfit] ||
      !Number.isInteger(s.job) ||
      !assignments[s.job] ||
      !Array.isArray(s.discoveries) ||
      !Array.isArray(s.bosses) ||
      !Array.isArray(s.fleet) ||
      s.fleet.length > names.length ||
      !s.fleet.every(
        (c) =>
          typeof c?.name === "string" &&
          [c.arrives, c.supportUntil].every(Number.isFinite) &&
          (c.mission === null ||
            (Number.isInteger(c.mission.job) &&
              !!contracts[c.mission.job] &&
              [c.mission.id, c.mission.ends, c.mission.pay].every(Number.isFinite))),
      ) ||
      !Array.isArray(s.enemies) ||
      !Array.isArray(s.ranks) ||
      s.ranks.length !== skills.length ||
      !s.ranks.every((n) => Number.isInteger(n) && n >= 0 && n <= 10) ||
      !Array.isArray(s.cars) ||
      !Array.isArray(s.ships) ||
      ![p.y, p.hp, p.stamina, s.time, s.stars, s.boat.hp, s.boat.speed].every(Number.isFinite) ||
      !["foot", "helm", "swim", "air", "car"].includes(p.mode) ||
      (p.mode === "helm" && p.deck !== -1) ||
      (p.mode !== "helm" && p.mode !== "foot" && p.deck !== -2) ||
      !s.enemies.every((e) => finitePoint(e.home)) ||
      s.cars.length !== roadCars.length ||
      s.ships.length !== ships.length ||
      ![s.locker, s.boat.cargo, p.cargo].every(
        (a) => Array.isArray(a) && a.every((n) => [0, 1, 2].includes(n)),
      ) ||
      !Number.isInteger(p.deck) ||
      p.deck < -2 ||
      p.deck >= ships.length ||
      (p.mode === "car" && !s.cars[p.car]) ||
      ![p, s.boat, s.air, ...s.ships, ...s.cars, ...s.enemies].every((o) =>
        [o.x, o.z, o.yaw].every(Number.isFinite),
      )
    )
      return null;
    // Keep inventory and progression even if an optional transition is damaged.
    if (!s.passage || !validPassage(s.passage)) delete s.passage;
    return s;
  } catch {
    return null;
  }
}
// A running voyage keeps a fixed owner and compares the entire previous
// snapshot before replacing it. Never merge inventories or add two payouts.
export class SaveSlot {
  owner = activeProfile();
  last: string | null = null;
  error = "";
  constructor() {
    try {
      this.last = readProfileText(PIRATES_KEY);
      if (this.last && !decode(this.last)) this.error = "Unreadable save. Restore a backup from Cloud saves.";
    } catch {
      this.error = "Local saves unavailable. Progress will last this session only.";
    }
  }
  current() {
    return decode(this.last);
  }
  resume(s: Empire, now: number) {
    s.notice = "";
    if (settle(s, now)) this.save(s);
  }
  save(s: Empire) {
    if (this.error) return false;
    try {
      if (this.owner !== activeProfile() || this.last !== readProfileText(PIRATES_KEY)) {
        this.error = "Save changed elsewhere. Exit and reopen to load the latest captain.";
        return false;
      }
      s.saved = Date.now();
      const raw = JSON.stringify(s);
      writeProfileText(PIRATES_KEY, raw);
      this.last = raw;
      return true;
    } catch {
      this.error = "Save failed. Check free browser storage.";
      return false;
    }
  }
}
