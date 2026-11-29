import { buildings, buildingLevel, recordRate } from "./buildings";
import { seededRandom } from "../../engine/math";
import type { Farm } from "./farm";

export const carp = [
  { id: "grass", name: "Grass carp", color: "#daa039", lure: "Reed tip", size: 32 },
  { id: "silver", name: "Silver carp", color: "#89b3bf", lure: "Green bead", size: 27 },
  { id: "bighead", name: "Bighead carp", color: "#697ec3", lure: "Plankton fly", size: 42 },
  { id: "common", name: "Common carp", color: "#d17648", lure: "Sinking bead", size: 24 },
] as const;
export type Carp = (typeof carp)[number]["id"];
export interface CatchRecord {
  count: number;
  longest: number;
}
export interface Village {
  records: Record<Carp, CatchRecord>;
  catches: number;
  stamps: number;
  progress: number;
}
export function newVillage(): Village {
  return {
    records: {
      grass: { count: 0, longest: 0 },
      silver: { count: 0, longest: 0 },
      bighead: { count: 0, longest: 0 },
      common: { count: 0, longest: 0 },
    },
    catches: 0,
    stamps: 0,
    progress: 0,
  };
}
export const requests = [
  {
    buyer: "Naturalists’ club",
    task: "Measure and release two carp.",
    event: "catch",
    target: 2,
    reward: 60,
  },
  {
    buyer: "Village kitchen",
    task: "Ship 40 coins of produce from market crates.",
    event: "ship",
    target: 40,
    reward: 90,
  },
  {
    buyer: "Reed Bank School",
    task: "Scatter three bundles of bank grass for the fish.",
    event: "feed",
    target: 3,
    reward: 75,
  },
  {
    buyer: "Ferry cook",
    task: "Send a full market crate with its order bonus.",
    event: "fullCrate",
    target: 1,
    reward: 115,
  },
  {
    buyer: "Water keeper",
    task: "Lower the white disc in Pond care to take a clarity reading.",
    event: "sample",
    target: 1,
    reward: 50,
  },
  {
    buyer: "Festival stewards",
    task: "Measure and release three carp for the festival survey.",
    event: "catch",
    target: 3,
    reward: 120,
  },
] as const;
export const landmarks = [
  {
    id: "lantern",
    ...buildings.lantern,
    job: "Night watch estimates dawn oxygen. Red lanterns warn of a low reading.",
  },
  {
    id: "boat",
    ...buildings.boat,
    job: "The boat pays an extra quarter of the order size for a full crate.",
  },
  {
    id: "pavilion",
    ...buildings.pavilion,
    job: "Beat an existing species record to earn 2 extra coins per centimetre gained.",
  },
] as const;
export const currentRequest = (v: Village) => requests[v.stamps % requests.length];
export const villageBonus = (v: Village) => landmarks.filter((l) => v.stamps >= l.stamps).length * 5;
export function credit(v: Village, event: (typeof requests)[number]["event"], amount: number) {
  const r = currentRequest(v);
  return event === r.event && v.progress < r.target
    ? { ...v, progress: Math.min(r.target, v.progress + amount) }
    : v;
}
export function catchDetails(f: Farm, perfect: boolean, lure?: Carp) {
  const stocked = carp.filter((s) => f.levels[s.id] > 0);
  const random = seededRandom(0xbad6e + f.village.catches * 73);
  const preferred = stocked.find((s) => s.id === lure);
  const species = preferred && random() < 0.72 ? preferred : stocked[Math.floor(random() * stocked.length)];
  const cm = Math.round(
    species.size * (0.65 + random() * 0.7) + (perfect ? 9 : 0) + f.levels[species.id] * 2,
  );
  const previous = f.village.records[species.id].longest;
  const recordPrize =
    f.village.stamps >= landmarks[2].stamps && previous > 0 ? recordRate(f) * Math.max(0, cm - previous) : 0;
  return {
    species,
    cm,
    recordPrize,
    reward: Math.round(cm * (perfect ? 0.85 : 0.5)) + recordPrize + 5 * (buildingLevel(f, "jetty") - 1),
  };
}

export const BITE_AT = 0.95;
export const ESCAPE_AT = 7.5;
export function tension(elapsed: number) {
  const leg = (Math.max(0, elapsed - BITE_AT) * 0.63) % 2;
  return 1 - Math.abs(leg - 1);
}
export function strike(elapsed: number, relaxed: boolean): "miss" | "catch" | "perfect" {
  if (!Number.isFinite(elapsed) || elapsed < BITE_AT || (!relaxed && elapsed >= ESCAPE_AT)) return "miss";
  if (relaxed) return "catch";
  const t = tension(elapsed);
  return t >= 0.62 && t <= 0.74 ? "perfect" : t >= 0.42 && t <= 0.88 ? "catch" : "miss";
}
export function readVillage(value: unknown): Village {
  const v = value as Village | undefined;
  const valid = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0;
  if (
    !v ||
    !valid(v.catches) ||
    !valid(v.stamps) ||
    !valid(v.progress) ||
    v.progress > currentRequest(v).target ||
    carp.some((s) => !valid(v.records?.[s.id]?.count) || !valid(v.records[s.id].longest)) ||
    carp.reduce((sum, s) => sum + v.records[s.id].count, 0) !== v.catches
  )
    return newVillage();
  return v;
}
