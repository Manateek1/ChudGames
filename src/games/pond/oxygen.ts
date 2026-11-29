import { clamp } from "../../engine/math";
import type { Farm } from "./farm";

// Percent of saturation in the pond simulation. Blooms can take it above 100%.
export const OXYGEN_MAX = 145;
export const HEALTHY_LOW = 72;
export const HEALTHY_HIGH = 104;
export const MIX_TARGET = 88;

export function fishYield(oxygen: number) {
  const distance = Math.max(HEALTHY_LOW - oxygen, oxygen - HEALTHY_HIGH, 0);
  const t = clamp(distance / 32, 0, 1);
  return 1 - t * t * (3 - 2 * t);
}
export function waterCondition(oxygen: number) {
  if (oxygen <= HEALTHY_LOW - 32) return "Gasping";
  if (oxygen < HEALTHY_LOW) return "Low";
  if (oxygen >= HEALTHY_HIGH + 32) return "Stressed";
  if (oxygen > HEALTHY_HIGH) return "High";
  return "Healthy";
}
export function fishCount(f: Farm) {
  return f.levels.grass + f.levels.silver + f.levels.bighead + f.levels.common;
}
export const wheelRunning = (f: Farm, dark: boolean) =>
  f.levels.wheel > 0 && (dark || f.oxygen > HEALTHY_HIGH);

export function nextOxygen(f: Farm, dark: boolean, cloudy: boolean) {
  const stock = fishCount(f);
  const daylightTarget = (cloudy ? 78 : 96) + Math.max(0, f.algae - 40) * (cloudy ? 0.25 : 1.2);
  const change = dark
    ? -(0.3 + f.algae * 0.0035 + f.silt * 0.003 + stock * 0.045 + (cloudy ? 0.14 : 0))
    : (daylightTarget - f.oxygen) * 0.033 - stock * 0.012;
  const exchange = wheelRunning(f, dark) ? (MIX_TARGET - f.oxygen) * 0.024 * f.levels.wheel : 0;
  return clamp(f.oxygen + change + exchange, 8, OXYGEN_MAX);
}
