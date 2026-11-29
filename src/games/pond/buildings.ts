import type { Farm, Station } from "./farm";

export const buildings = {
  farmhouse: {
    name: "Farmhouse",
    detail: "The farm crew cuts bank grass and feeds your carp.",
    effect: "Adds 10 percentage points to the fish sales boost while feeding.",
    cost: 120,
    stamps: 0,
  },
  market: {
    name: "Market stall",
    detail: "The stall holds your harvest until you ship a crate.",
    effect: "Adds 10% of the order size to every full crate payout.",
    cost: 160,
    stamps: 0,
  },
  jetty: {
    name: "Fishing jetty",
    detail: "Cast here to measure carp and release them for coins.",
    effect: "Pays 5 more coins per landed catch.",
    cost: 135,
    stamps: 0,
  },
  lantern: {
    name: "Lantern walk",
    detail: "The night watch forecasts dawn oxygen and warns when the pond needs care.",
    effect: "Manual mixing can correct 5 more oxygen points per use.",
    cost: 240,
    stamps: 1,
  },
  boat: {
    name: "Tea boat",
    detail: "Village traders pay freight when you ship a full crate.",
    effect: "Adds 10% of the order size to the boat’s freight payment.",
    cost: 360,
    stamps: 3,
  },
  pavilion: {
    name: "Festival pavilion",
    detail: "The village awards prizes when you beat a species length record.",
    effect: "Pays 1 more prize coin per centimetre gained.",
    cost: 480,
    stamps: 6,
  },
} as const;
export type Building = keyof typeof buildings;
export type FarmObject = Station | Building;
export const MAX_BUILDING_LEVEL = 3;
export const isBuilding = (id: FarmObject): id is Building => Object.hasOwn(buildings, id);
export const buildingLevel = (f: Farm, id: Building) =>
  f.village.stamps >= buildings[id].stamps ? (f.buildingLevels[id] ?? 1) : 0;
export const buildingPrice = (f: Farm, id: Building) => buildings[id].cost * buildingLevel(f, id);
export function readBuildingLevels(raw: unknown) {
  const levels: Partial<Record<Building, number>> = {};
  if (!raw || typeof raw !== "object") return levels;
  for (const id of Object.keys(buildings) as Building[]) {
    const n: unknown = Reflect.get(raw, id);
    if (typeof n === "number" && Number.isInteger(n) && n >= 2 && n <= MAX_BUILDING_LEVEL) levels[id] = n;
  }
  return levels;
}

export const freightPercent = (f: Farm) => 25 + 10 * (buildingLevel(f, "boat") - 1);
export const recordRate = (f: Farm) => 1 + buildingLevel(f, "pavilion");
