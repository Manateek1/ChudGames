import { Box3, Ray, Vector3 } from "three";
import type { Empire, Enemy, Player, Vessel } from "./empire";
import { clearDeck, clearPath, deckDistance, distance, local, ships, world, type Pose } from "./world";

// The chase camera looks down over the character or vehicle. Keep the sight
// clear of the player's model and use exactly the same spot for the HUD and ray.
export function sightHeight(mode: Player["mode"]) {
  if (mode === "helm" || mode === "car") return 0.3;
  return mode === "foot" ? 0.4 : 0.38;
}

export const guardOffset = (width: number, slot: number) => ({
  x: (slot % 2 ? 1 : -1) * width * 0.36,
  z: slot < 2 ? -2 : 2.7,
});

// Older saves just record a count, with survivors occupying the first slots.
export const livingGuards = (a: Vessel) => a.guardMask ?? (1 << a.guards) - 1;

export function exposedGuard(a: Vessel, id: number, from: Pose, slot: number) {
  return (
    (livingGuards(a) & (1 << slot)) !== 0 && clearDeck(id, local(a, from), guardOffset(ships[id].w, slot))
  );
}

type Shot = { to: Vector3; target?: Enemy | Vessel; guard?: number };
const up = new Vector3(0, 1, 0);

export function aimShot(s: Empire, ray: Ray, range: number): Shot {
  const p = s.player;
  const to = ray.at(range + distance(p, ray.origin), new Vector3());
  const shot: Shot = { to };
  const sight = new Ray(),
    bounds = new Box3(),
    contact = new Vector3(),
    center = new Vector3();
  let best = Infinity;

  // Work in each target's local space so a broadside and a bow have different silhouettes.
  function consider(
    target: Enemy | Vessel,
    pose: Pose,
    w: number,
    d: number,
    low: number,
    high: number,
    guard?: number,
  ) {
    const offset = local(pose, ray.origin);
    sight.origin.set(offset.x, ray.origin.y, offset.z);
    sight.direction.copy(ray.direction).applyAxisAngle(up, pose.yaw);
    bounds.min.set(-w / 2, low, -d / 2);
    bounds.max.set(w / 2, high, d / 2);
    const depth = bounds.getCenter(center).sub(sight.origin).dot(sight.direction);
    if (depth < 0) return;
    const direct = sight.intersectBox(bounds, contact);
    let error = 0;
    if (!direct) {
      // A little forgiveness around the silhouette, never ahead of a direct hit.
      const margin = Math.min(3.2, 0.16 + depth * (0.054 + s.ranks[2] * 0.005));
      if (!sight.intersectBox(bounds.clone().expandByScalar(margin), contact)) return;
      sight.at(depth, contact);
      error = bounds.distanceToPoint(contact) / margin;
      bounds.clampPoint(contact, contact);
    }
    const score = direct ? contact.distanceTo(sight.origin) : 1000 + error;
    if (score >= best) return;
    const point = world(pose, contact.x, contact.z);
    if ((point.x - p.x) * ray.direction.x + (point.z - p.z) * ray.direction.z < -0.1 || !clearPath(p, point))
      return;
    best = score;
    shot.target = target;
    shot.guard = guard;
    to.set(point.x, contact.y, point.z);
  }

  for (const e of s.enemies) {
    if (e.hp > 0 && (e.kind !== "police" || s.stars > 0) && distance(e, p) <= range)
      consider(e, e, 0.68, 0.56, 1, 2.84);
  }
  for (const [i, a] of s.ships.entries()) {
    const d = ships[i];
    if (a.respawn || !a.guards || deckDistance(a, p, d) > range) continue;
    if (p.deck !== i) {
      consider(a, a, d.w, d.d, 0, d.h + 2.6);
      continue;
    }
    // Once aboard, only a visible guard can take a hit.
    for (let j = 0; j < d.guards; j++) {
      if (!exposedGuard(a, i, p, j)) continue;
      const slot = guardOffset(d.w, j);
      consider(a, { ...world(a, slot.x, slot.z), yaw: a.yaw }, 0.7, 0.6, d.h, d.h + 1.85, j);
    }
  }
  return shot;
}
