import type { Car } from "./empire";
import {
  along,
  distance,
  house,
  inside,
  locations,
  manor,
  onLand,
  solid,
  world,
  type Point,
  type Pose,
} from "./world";

// Match the counters and vendors in harbor.ts. They block movement but are
// low enough to aim over. Allow a captain from an old save to walk out.
const stalls = locations.slice(1, 6).map(({ x, z }) => ({ x: x - 1.24, z, w: 1.97, d: 3.72 }));
export function atCounter(p: Point, r = 0.27) {
  return p.x < -9 && stalls.some((b) => inside(p, b, r));
}

// The car body extends 1.1 m past either end of a 2.2 m centre line.
const ends = [-1.1, 0, 1.1];
function carGap(car: Pose, p: Point) {
  const x = p.x - car.x,
    z = p.z - car.z,
    cs = Math.cos(car.yaw),
    sn = Math.sin(car.yaw);
  return Math.hypot(x * cs + z * sn, Math.max(0, Math.abs(z * cs - x * sn) - 1.1));
}
export function blockedByCar(cars: Car[], p: Point, ignore = -1, radius = 0.26) {
  return cars.some(
    (car, i) =>
      i !== ignore && car.hp > 0 && distance(car, p) < 2.2 + radius && carGap(car, p) < 1.06 + radius,
  );
}
function blockedRoad(q: Point) {
  return (
    solid(q, 1.06) ||
    !onLand(q, -1.06) ||
    inside(q, house, 1.06) ||
    inside(q, manor, 1.06) ||
    atCounter(q, 1.06)
  );
}
export function canDrive(cars: Car[], index: number, next: Pose) {
  const car = cars[index];
  for (const offset of ends) {
    const q = along(next, next.yaw, offset);
    // Existing vehicles parked next to a wall must still be able to back out.
    if (blockedRoad(q) && !blockedRoad(along(car, car.yaw, offset))) return false;
    for (const other of cars) {
      if (other === car || other.hp <= 0 || distance(other, q) > 3.3) continue;
      const gap = carGap(other, q);
      if (gap < 2.14 && gap < carGap(other, along(car, car.yaw, offset))) return false;
    }
  }
  return true;
}
export function landingSpot(p: Pose, cars: Car[]) {
  if (
    !onLand(p, -1.8) ||
    solid(p, 2) ||
    inside(p, house, 2) ||
    inside(p, manor, 2) ||
    atCounter(p, 2) ||
    blockedByCar(cars, p, -1, 1.65)
  )
    return null;
  // Disembark beside the cabin so the chase camera doesn't start in the tail.
  for (const side of [1, -1]) {
    const q = world(p, side * 2.45, 0);
    if (
      onLand(q) &&
      !solid(q) &&
      !atCounter(q) &&
      !inside(q, house) &&
      !inside(q, manor) &&
      !blockedByCar(cars, q)
    )
      return q;
  }
  return null;
}
