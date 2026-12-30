import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from "three";
import { sightHeight } from "./aim";
import { launchSpeed } from "./motion";
import type { Voyage } from "./simulation";
import { clamp, distance, local, ships, solid } from "./world";

const footDistance = 4.35;

export function createChaseCamera(v: Voyage, reduced: boolean) {
  const s = v.s,
    camera = new PerspectiveCamera(54, 1, 0.055, 355),
    aim = new Vector3(),
    overhead = new Plane(),
    crosshair = new Vector2(),
    sight = new Raycaster();
  let boom = footDistance;

  function cameraRay(dt: number) {
    const p = s.player,
      driving = p.mode === "car",
      air = p.mode === "air",
      helm = p.mode === "helm",
      swim = p.mode === "swim";
    const speed = helm ? Math.abs(s.boat.speed) : driving ? Math.abs(s.cars[p.car].speed) : air ? 20 : 0;
    const yaw = v.heading,
      sn = Math.sin(yaw),
      cs = Math.cos(yaw);
    const wide = camera.aspect > 1,
      ride = helm || air || driving;
    const desired = air ? 15 : helm ? 11.6 : driving ? 7.6 : swim ? 4.6 : footDistance;
    // Keep the boom, the captain and the sight in the same vertical plane.
    const lookY = p.y + (air ? 4.95 : ride ? 1.65 : swim ? 1.71 : 1.79);
    const angle = clamp(v.pitch + (air ? 0.41 : ride ? 0.171 : 0), -0.21, 1.1);
    aim.set(p.x, lookY, p.z);
    // Cut only overhead fittings behind a walking captain. Keep them
    // visible in the wider view when the player takes the wheel.
    overhead.normal.set(sn, 0, -cs);
    overhead.constant = p.mode === "foot" ? -overhead.normal.dot(aim) : camera.far;
    let len = desired;
    if (!air)
      for (let i = 0.38; i <= desired; i += 0.25) {
        const point = { x: aim.x - sn * i, z: aim.z + cs * i };
        const parked =
          !driving &&
          s.cars.some(
            (car) => car.hp > 0 && distance(car, point) < 2.2 && Math.abs(local(car, point).x) < 1.14,
          );
        if (
          parked ||
          (distance(s.air, point) < 3 && Math.abs(local(s.air, point).x) < 1.5) ||
          solid(point, 0.21) ||
          s.ships.some((a, j) => {
            if (a.respawn || distance(a, point) > 21) return false;
            const l = local(a, point),
              d = ships[j];
            const cabin = l.z > d.d * 0.15 && l.z < d.d * 0.42 && Math.abs(l.x) < d.w * 0.43;
            const stacks =
              d.type !== "yacht" &&
              l.z < -d.d * 0.088 &&
              l.z > -d.d * 0.344 &&
              Math.abs(l.x) < d.w * 0.378 &&
              Math.abs(l.x) > d.w * 0.08;
            return (
              cabin ||
              stacks ||
              ((swim || p.deck === -1) &&
                Math.abs(l.x) < d.w / 2 + 0.22 &&
                Math.abs(l.z) < d.d / 2 &&
                aim.y + Math.tan(angle) * i < d.h + 0.42)
            );
          })
        ) {
          len = Math.max(0.42, i - 0.26);
          break;
        }
      }
    if (!driving && len < 1.4 && s.cars.some((c) => distance(c, p) < 4)) {
      len = Math.min(2.3, desired);
      aim.y += 0.23;
    }
    if (air) boom = desired;
    boom = Math.min(len, boom + (len - boom) * (1 - Math.exp(-dt * 8)));
    // Let the captain rise in frame only when there's enough clearance
    // between their head and the reticle.
    if (v.jumpSpeed) {
      const lift = Math.max(0, 1 - (v.jumpSpeed / launchSpeed) ** 2);
      aim.y -= 0.25 * lift * clamp((boom - 2.5) / (footDistance - 2.5), 0, 1);
    }
    // Lift both ends of the camera boom near walls so collisions don't tilt the sight.
    if (!swim) aim.y += 0.72 * clamp((2.5 - boom) / 1.8, 0, 1);
    camera.position.set(aim.x - sn * boom, Math.max(0.36, aim.y + Math.tan(angle) * boom), aim.z + cs * boom);
    camera.lookAt(aim);
    const fov = (wide ? 53 : 66) + (reduced ? 0 : speed * 0.47);
    if (Math.abs(fov - camera.fov) > 0.05) {
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    sight.setFromCamera(crosshair.set(0, 1 - 2 * sightHeight(p.mode)), camera);
    return sight.ray;
  }

  return { camera, cameraRay, overhead };
}
