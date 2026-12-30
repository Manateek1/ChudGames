import { contracts, type Empire } from "./empire";
import {
  along,
  bearing,
  clamp,
  distance,
  islands,
  limits,
  onLand,
  wrap,
  type Pose,
  type Point,
} from "./world";

export type Escort = Pose & { active: boolean; support: boolean };
// Contract travel is derived from the same timestamps as settlement. A reload
// or an offline interval never starts a second job, or a second voyage.
export function berth(i: number): Escort {
  return { x: 11 + (i % 4) * 7, z: 17 + Math.floor(i / 4) * 11, yaw: 0, active: false, support: false };
}
// Pick a station on the same coast as the captain, including on islands.
// Keep a full boat length between the escort and the world boundary.
function station(s: Empire, i: number) {
  const p = s.player;
  const spread = (i % 2 ? -1 : 1) * (1.7 + Math.floor(i / 2) * 0.65);
  const isle = islands.find((a) => distance(a, p) < a.r + 4);
  if (isle) {
    const arc = ((i % 2 ? -1 : 1) * Math.ceil(i / 2) * 7) / isle.r;
    return along(isle, bearing(isle, p) + arc, isle.r + 5 + (i % 2) * 2);
  }
  const target = p.x < 0 ? { x: 6, z: p.z } : p;
  for (let j = 0; j < 16; j++) {
    const q = along(target, s.boat.yaw + spread + (j * Math.PI) / 8, 10 + i * 1.85);
    if (q.x < limits.right - 4 && q.z > limits.top + 4 && q.z < limits.bottom - 4 && !onLand(q, 4)) return q;
  }
  // At a map corner all outward headings can be blocked.
  return { x: clamp(target.x, 6, limits.right - 4), z: clamp(target.z, limits.top + 4, limits.bottom - 4) };
}

export function navigate(ships: Escort[], s: Empire, dt: number, now: number) {
  for (let i = 0; i < ships.length; i++) {
    const c = s.fleet[i],
      ship = ships[i];
    ship.active = !!c;
    if (!c) continue;
    const support = c.arrives > 0 && c.supportUntil > now;
    const dock = berth(i);
    let dest: Point = dock,
      heading = dock.yaw;
    if (c.mission) {
      const job = contracts[c.mission.job];
      const elapsed = clamp(1 - (c.mission.ends - now) / (job.seconds * 1000), 0, 1);
      const angle = Math.PI * 2 * elapsed;
      const east = 42 + c.mission.job * 9,
        north = 48 + i * 4;
      dest = { x: dock.x + (1 - Math.cos(angle)) * east, z: dock.z - Math.sin(angle) * north };
      heading = Math.atan2(Math.sin(angle) * east, Math.cos(angle) * north);
    } else if (support) {
      dest = station(s, i);
      heading = s.boat.yaw;
    }
    if ((!ship.support && !support) || (!ship.support && support && c.arrives <= now)) {
      ship.x = dest.x;
      ship.z = dest.z;
      ship.yaw = heading;
    } else {
      const gap = distance(ship, dest);
      const speed = support && now < c.arrives ? (gap * 1000) / Math.max(1, c.arrives - now) : 27;
      const direction = gap > 2 ? bearing(ship, dest) : heading;
      const ride = along(ship, bearing(ship, dest), Math.min(gap, dt * speed));
      ship.x = ride.x;
      ship.z = ride.z;
      ship.yaw = wrap(ship.yaw + clamp(wrap(direction - ship.yaw), -dt * 4, dt * 4));
    }
    ship.support = support || (ship.support && !c.mission && distance(ship, dest) > 0.3);
  }
}
