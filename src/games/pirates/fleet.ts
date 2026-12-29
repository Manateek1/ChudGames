import { contracts, type Empire } from "./empire";
import { along, bearing, clamp, distance, onLand, wrap, type Pose, type Point } from "./world";

export type Escort = Pose & { active: boolean; support: boolean };
// Contract travel is derived from the same timestamps as settlement. A reload
// or an offline interval never starts a second job, or a second voyage.
export function berth(i: number): Escort {
  return { x: 11 + (i % 4) * 7, z: 17 + Math.floor(i / 4) * 11, yaw: 0, active: false, support: false };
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
      const p = s.player;
      const target = onLand(p) && p.x < 0 ? { x: 6, z: p.z } : p;
      dest = along(target, s.boat.yaw + (i % 2 ? -1 : 1) * (1.7 + Math.floor(i / 2) * 0.65), 10 + i * 1.85);
      if (onLand(dest, 2)) dest = { x: 8 + i * 4.5, z: p.z + 12 };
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
