import { activeProfile, readProfileText, writeProfileText } from "../../engine/profileStorage";
import type { Empire, Quality } from "./empire";
import { graphics, settle } from "./empire";
import { ships, roadCars, outfits } from "./world";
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
      !Array.isArray(s.fleet) ||
      !Array.isArray(s.enemies) ||
      s.ranks.length !== 8 ||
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
