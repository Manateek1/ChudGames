import {
  buildingLevel,
  buildingPrice,
  freightPercent,
  MAX_BUILDING_LEVEL,
  readBuildingLevels,
  type Building,
} from "./buildings";
import { fishYield, MIX_TARGET, nextOxygen, OXYGEN_MAX } from "./oxygen";
import { clamp } from "../../engine/math";

import {
  catchDetails,
  credit,
  currentRequest,
  newVillage,
  landmarks,
  readVillage,
  villageBonus,
  type Village,
  type Carp,
} from "./village";

export const stations = [
  {
    id: "grass",
    name: "Grass carp",
    cost: 35,
    detail:
      "Grass carp eat grass from the bank. Scatter it for a short sales boost. Feed scraps add bottom mud and help algae grow.",
  },
  {
    id: "silver",
    name: "Silver carp",
    cost: 65,
    detail:
      "Silver carp strain tiny green algae out of the water. They earn more when there is plenty to eat.",
  },
  {
    id: "bighead",
    name: "Bighead carp",
    cost: 150,
    detail:
      "Water fleas are tiny animals that eat algae. Bighead carp eat those water fleas, giving your pond another source of income.",
  },
  {
    id: "common",
    name: "Common carp",
    cost: 320,
    detail:
      "Common carp search the bottom mud for food. They slow the buildup of silt and release nutrients for algae.",
  },
  {
    id: "ducks",
    name: "Duck house",
    cost: 650,
    detail:
      "Ducks earn coins from eggs. Their manure fertilizes algae. Use Pond care to hold it back when the water gets too green.",
  },
  {
    id: "nursery",
    name: "Four-inch nursery",
    cost: 900,
    detail:
      "Ducks can swallow tiny fish. The nursery raises young carp to four inches before release, protecting fish income.",
  },
  {
    id: "wheel",
    name: "Paddle wheel",
    cost: 1450,
    detail: "Mix water automatically at night and when oxygen runs high. Upgrades mix it faster.",
  },
  {
    id: "dike",
    name: "Mulberry dike",
    cost: 2400,
    detail:
      "A dike is the raised bank of the pond. Put dredged mud there to feed mulberry trees. Silkworms eat their leaves and produce silk for the fair.",
  },
] as const;
export type Station = (typeof stations)[number]["id"];
type Levels = Record<Station, number>;
export const MAX_LEVEL = 5;
export const DAY = 144;
export const OFFLINE_CAP = 4 * 3600;
export const SAVE_KEY = "chudgames.mulberry-pond.v1";
export type Manure = 0 | 1 | 2;
export interface Farm {
  levels: Levels;
  buildingLevels: Partial<Record<Building, number>>;
  village: Village;
  coins: number;
  sales: number;
  time: number;
  algae: number;
  fleas: number;
  silt: number;
  oxygen: number;
  mixCooldown: number;
  lesson: number;
  compost: number;
  manure: Manure;
  fed: number;
  harvest: number;
  silk: number;
  seasons: number;
}

export const newFarm = (): Farm => ({
  buildingLevels: {},
  levels: { grass: 1, silver: 0, bighead: 0, common: 0, ducks: 0, nursery: 0, wheel: 0, dike: 0 },
  village: newVillage(),
  coins: 65,
  sales: 0,
  time: 0,
  algae: 44,
  fleas: 30,
  silt: 12,
  oxygen: 61,
  mixCooldown: 0,
  lesson: 0,
  compost: 0,
  manure: 1,
  fed: 0,
  harvest: 0,
  silk: 0,
  seasons: 0,
});
export const night = (f: Farm) => f.time % DAY >= DAY * 0.58;
export const clarity = (f: Farm) => Math.round(26 - f.algae * 0.24);
export function clarityAdvice(f: Farm, inches: number) {
  if (inches < 12) {
    if (f.levels.ducks && f.manure > 0) return "Dense algae. Hold back duck manure and sample again later.";
    if (f.levels.silver < MAX_LEVEL) return "Dense algae. Stock another silver carp to filter the water.";
    return "Dense algae. Space out grass feedings and check oxygen before dawn.";
  }
  if (inches > 18) {
    if (f.levels.ducks && f.manure < 2)
      return "Little algae for the silver carp. Increase duck manure and sample again later.";
    return "Little algae. Feed the grass carp to return nutrients to the water.";
  }
  return "Algae are in the 12–18 inch target. Keep the current feeding routine.";
}
export function price(f: Farm, index: number) {
  const s = stations[index];
  return Math.ceil(s.cost * 1.85 ** f.levels[s.id]);
}
export function unlocked(f: Farm, i: number) {
  return i === 0 || f.levels[stations[i - 1].id] > 0;
}
export function saleRate(f: Farm) {
  const l = f.levels;
  const oxygenFactor = fishYield(f.oxygen);
  const survival = l.ducks && !l.nursery ? 0.75 : 1;
  const fish =
    2 * l.grass +
    l.silver * (1 + f.algae / 18) +
    l.bighead * (2 + f.fleas / 10) +
    l.common * (4 + f.silt / 12);
  const fishSales =
    fish *
    oxygenFactor *
    survival *
    (f.fed ? 1.7 + 0.1 * (buildingLevel(f, "farmhouse") - 1) : 1) *
    (1 + 0.08 * l.nursery);
  return (
    (fishSales + 6 * l.ducks + (f.compost > 0 ? 10 * l.dike : 0)) *
    (1 + 0.2 * f.seasons) *
    (1 + villageBonus(f.village) / 100)
  );
}
export function upgradeEffect(f: Farm, id: Station) {
  const level = f.levels[id];
  if (level >= MAX_LEVEL) return "";
  if (id === "wheel")
    return level
      ? "The larger wheel corrects oxygen faster as night demand rises."
      : "Automatically mixes the water every night and during daytime oxygen spikes.";
  if (id === "dike")
    return `With compost, silk production rises to ${(0.45 * (level + 1)).toFixed(2)} per second.`;
  const upgraded = { ...f, levels: { ...f.levels, [id]: level + 1 } };
  const gain = saleRate(upgraded) - saleRate(f);
  if (gain <= 0) return "Fish sales are paused. Restore oxygen to earn from this upgrade.";
  return `+${gain.toFixed(1)} coins/s at current pond conditions.`;
}

export const orderSize = (f: Farm) => 24 + 8 * Object.values(f.levels).reduce((sum, level) => sum + level, 0);
export const freightBonus = (f: Farm) =>
  f.village.stamps >= landmarks[1].stamps && f.harvest >= orderSize(f)
    ? Math.floor((orderSize(f) * freightPercent(f)) / 100)
    : 0;
export const harvestValue = (f: Farm) =>
  Math.floor(f.harvest) +
  (f.harvest >= orderSize(f)
    ? Math.floor((orderSize(f) * (50 + 10 * (buildingLevel(f, "market") - 1))) / 100)
    : 0) +
  freightBonus(f);
export type Action =
  | { type: "guide"; open: boolean }
  | { type: "buy"; index: number; level?: number }
  | { type: "improve"; id: Building; level: number }
  | { type: "catch"; serial: number; perfect: boolean; lure?: Carp }
  | { type: "claim"; stamp: number }
  | { type: "manure"; value: Manure }
  | { type: "feed" | "ship" | "dredge" | "fair" | "sample" | "mix" };
export const fairReady = (f: Farm) => f.levels.dike > 0 && f.silk >= 40 && f.coins >= 3000;
export const lessonActions = ["mix", "feed", "ship", "sample", "buy", "catch"] as const;
export function act(f: Farm, a: Action): Farm {
  if (a.type === "guide") return { ...f, lesson: a.open ? 0 : lessonActions.length };
  const next = applyAction(f, a);
  if (next === f || lessonActions[f.lesson] !== a.type || (a.type === "buy" && a.index !== 1)) return next;
  let lesson = f.lesson + 1;
  if (lessonActions[lesson] === "buy" && next.levels.silver > 0) lesson++;
  return { ...next, lesson };
}

function applyAction(f: Farm, a: Exclude<Action, { type: "guide" }>): Farm {
  switch (a.type) {
    case "buy": {
      const s = stations[a.index];
      if (
        !s ||
        (a.level !== undefined && f.levels[s.id] !== a.level) ||
        !unlocked(f, a.index) ||
        f.levels[s.id] >= MAX_LEVEL ||
        f.coins < price(f, a.index)
      )
        return f;
      return {
        ...f,
        coins: f.coins - price(f, a.index),
        levels: { ...f.levels, [s.id]: f.levels[s.id] + 1 },
      };
    }
    case "improve": {
      const level = buildingLevel(f, a.id),
        cost = buildingPrice(f, a.id);
      if (level !== a.level || level === 0 || level >= MAX_BUILDING_LEVEL || f.coins < cost) return f;
      return { ...f, coins: f.coins - cost, buildingLevels: { ...f.buildingLevels, [a.id]: level + 1 } };
    }
    case "mix": {
      if (f.mixCooldown > 0) return f;
      const power = 22 + 5 * Math.max(0, buildingLevel(f, "lantern") - 1);
      return { ...f, oxygen: f.oxygen + clamp(MIX_TARGET - f.oxygen, -power, power), mixCooldown: 10 };
    }
    case "feed":
      return f.fed > 0 || fishYield(f.oxygen) === 0
        ? f
        : { ...f, fed: 12, village: credit(f.village, "feed", 1) };
    case "ship": {
      const bonus = harvestValue(f);
      return bonus < 1
        ? f
        : {
            ...f,
            coins: f.coins + bonus,
            sales: f.sales + bonus,
            harvest: f.harvest - Math.floor(f.harvest),
            village:
              currentRequest(f.village).event === "fullCrate" && f.harvest >= orderSize(f)
                ? credit(f.village, "fullCrate", 1)
                : credit(f.village, "ship", bonus),
          };
    }
    case "manure":
      return f.levels.ducks ? { ...f, manure: a.value } : f;
    case "dredge":
      return f.silt < 20 ? f : { ...f, silt: 5, compost: Math.min(100, f.compost + f.silt - 5) };
    case "sample": {
      const village = credit(f.village, "sample", 1);
      return village === f.village && lessonActions[f.lesson] !== "sample" ? f : { ...f, village };
    }
    case "catch": {
      const v = f.village;
      if (a.serial !== v.catches) return f;
      const { species, cm, reward } = catchDetails(f, a.perfect, a.lure);
      const record = v.records[species.id];
      const records = {
        ...v.records,
        [species.id]: { count: record.count + 1, longest: Math.max(record.longest, cm) },
      };
      return {
        ...f,
        coins: f.coins + reward,
        sales: f.sales + reward,
        village: { ...credit(v, "catch", 1), catches: v.catches + 1, records },
      };
    }
    case "claim": {
      const v = f.village,
        r = currentRequest(v);
      if (a.stamp !== v.stamps || v.progress < r.target) return f;
      return {
        ...f,
        coins: f.coins + r.reward,
        sales: f.sales + r.reward,
        village: { ...v, stamps: v.stamps + 1, progress: 0 },
      };
    }
    case "fair":
      return fairReady(f)
        ? {
            ...newFarm(),
            seasons: f.seasons + 1,
            village: f.village,
            buildingLevels: f.buildingLevels,
            lesson: f.lesson,
          }
        : f;
  }
}

// One-second steps keep active and offline production identical across day boundaries.
export function advance(farm: Farm, seconds: number): Farm {
  const steps = Number.isFinite(seconds) ? clamp(Math.floor(seconds), 0, OFFLINE_CAP) : 0;
  if (!steps) return farm;
  const f = { ...farm };
  const l = f.levels;
  for (let i = 0; i < steps; i++) {
    const dark = night(f);
    const cloudy = Math.floor(f.time / DAY) % 3 === 2;
    const worms = l.dike > 0 && f.compost > 0;
    const bloom =
      44 +
      (f.fed > 0 ? 5 : 0) -
      0.09 * f.fleas +
      l.grass * 4 +
      l.ducks * f.manure * 9 -
      l.silver * 6 +
      l.common * 1.5 +
      (worms ? 6 : 0);
    f.algae = clamp(f.algae + (bloom - f.algae) * 0.024, 3, 98);
    f.fleas = clamp(f.fleas + (f.algae * 0.85 - l.bighead * 4 - f.fleas) * 0.035, 2, 98);
    f.silt = clamp(
      f.silt + (f.fed > 0 ? 0.09 : 0) + 0.11 * l.grass + 0.05 * l.ducks * f.manure - 0.07 * l.common,
      0,
      100,
    );
    f.oxygen = nextOxygen(f, dark, cloudy);
    f.mixCooldown = Math.max(0, f.mixCooldown - 1);
    if (worms) {
      f.silk += 0.45 * l.dike;
      f.compost = Math.max(0, f.compost - 0.13 * l.dike);
    }
    const income = saleRate(f);
    f.coins += income;
    f.sales += income;
    f.harvest = Math.min(500 * (1 + l.common + l.dike), f.harvest + income * 0.24);
    f.fed = Math.max(0, f.fed - 1);
    f.time++;
  }
  return f;
}

export function dawnForecast(f: Farm) {
  if (f.village.stamps < landmarks[0].stamps || !night(f)) return null;
  return advance(f, DAY - (f.time % DAY)).oxygen;
}

export function encode(farm: Farm, at: number) {
  return JSON.stringify({ version: 1, at, farm });
}
export function restore(raw: string | null, now: number) {
  const fresh = () => ({ farm: newFarm(), away: 0 });
  try {
    const data = JSON.parse(raw ?? "null");
    if (data?.version !== 1 || !Number.isFinite(data.at) || !data.farm) return fresh();
    const f: Farm = {
      ...data.farm,
      buildingLevels: readBuildingLevels(data.farm.buildingLevels),
      lesson: data.farm.lesson ?? 0,
      mixCooldown: data.farm.mixCooldown ?? 0,
      village: readVillage(data.farm.village),
    };
    const numbers = Object.keys(newFarm()).filter(
      (k) => k !== "levels" && k !== "village" && k !== "buildingLevels",
    ) as Exclude<keyof Farm, "levels" | "village" | "buildingLevels">[];
    if (numbers.some((k) => !Number.isFinite(f[k]) || f[k] < 0 || f[k] > Number.MAX_SAFE_INTEGER))
      return fresh();
    if (
      ![0, 1, 2].includes(f.manure) ||
      !Number.isInteger(f.time) ||
      !Number.isInteger(f.seasons) ||
      [f.algae, f.fleas, f.silt, f.compost].some((x) => x > 100) ||
      f.oxygen > OXYGEN_MAX ||
      !Number.isInteger(f.lesson) ||
      f.lesson > lessonActions.length ||
      !Number.isInteger(f.mixCooldown) ||
      f.mixCooldown > 10 ||
      f.fed > 12
    )
      return fresh();
    if (
      stations.some(
        ({ id }, i) =>
          !Number.isInteger(f.levels[id]) ||
          f.levels[id] < 0 ||
          f.levels[id] > MAX_LEVEL ||
          (f.levels[id] > 0 && !unlocked(f, i)),
      ) ||
      !f.levels.grass
    )
      return fresh();
    const elapsed = Math.min(OFFLINE_CAP, Math.max(0, Math.floor((now - data.at) / 1000)));
    const farm = advance(f, elapsed);
    return { farm, away: elapsed >= 60 ? Math.floor(farm.sales - f.sales) : 0 };
  } catch {
    return fresh();
  }
}
