import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from "three";
import { aimShot, sightHeight } from "./aim";
import { seaHeight } from "./swell";
import { launchSpeed } from "./motion";
import type { Voyage } from "./simulation";
import { clamp, distance, local, pointOnDeck, ships, skiff, solid } from "./world";

const footDistance = 4.35;

export function createChaseCamera(v: Voyage, reduced: boolean) {
  const s = v.s,
    camera = new PerspectiveCamera(54, 1, 0.055, 355),
    aim = new Vector3(),
    overhead = new Plane(),
    crosshair = new Vector2(),
    sight = new Raycaster();
  let boom = footDistance,
    blend = 0,
    focusDistance = 18,
    baseFov = camera.fov;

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
    // Sample depth once, without snapping to a target or following it. Keep
    // the point under the reticle still as the lens and shoulder move.
    if (ride || v.climb || v.panel || v.friendly) blend = 0;
    else if (dt > 0) {
      if (v.aiming && blend === 0) {
        const shot = aimShot(s, sight.ray, 52);
        focusDistance = shot.target ? Math.max(4, shot.to.distanceTo(sight.ray.origin)) : 18;
      }
      blend = clamp(blend + ((v.aiming ? 1 : -1) * dt) / (reduced ? 0.08 : 0.2), 0, 1);
    }
    const zoom = blend * blend * (3 - 2 * blend);
    const desired = air ? 15 : helm ? 11.6 : driving ? 7.6 : swim ? 3.5 : footDistance;
    const reach = desired + (2.12 - desired) * zoom;
    const shoulder = Math.min(0.66, camera.aspect * 0.64) * zoom;
    const lookY = p.y + (air ? 4.95 : ride ? 1.65 : swim ? 1.97 : 1.79);
    const angle = clamp(v.pitch + (air ? 0.41 : ride ? 0.171 : swim ? -0.09 : 0), -0.21, 1.1);
    aim.set(p.x, lookY, p.z);
    // Cut only overhead fittings behind a walking captain. Keep them
    // visible in the wider view when the player takes the wheel.
    overhead.normal.set(sn, 0, -cs);
    overhead.constant = p.mode === "foot" ? -overhead.normal.dot(aim) : camera.far;
    let len = desired;
    if (!air)
      for (let i = 0.38; i <= desired; i += 0.25) {
        const offset = shoulder * Math.min(1, i / reach);
        const point = { x: aim.x - sn * i + cs * offset, z: aim.z + cs * i + sn * offset };
        const parked =
          !driving &&
          s.cars.some(
            (car) => car.hp > 0 && distance(car, point) < 2.2 && Math.abs(local(car, point).x) < 1.14,
          );
        if (
          parked ||
          (swim && pointOnDeck(s.boat, point, skiff, 0.12)) ||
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
          len = Math.max(0.18, i - 0.26);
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
    const depth = Math.min(reach, boom);
    const side = shoulder * (depth / reach);
    const drop = (swim ? 0.44 : 0.29) * zoom * (depth / reach);
    const x = p.x - sn * depth + cs * side,
      z = p.z + cs * depth + sn * side;
    const floor = swim ? seaHeight(x, z, s.time) + 0.36 : 0.36;
    const slope = Math.tan(angle);
    camera.position.set(x, Math.max(floor, aim.y + slope * depth - drop), z);

    const normal = (wide ? 53 : 66) + (reduced ? 0 : speed * 0.47);
    baseFov += (normal - baseFov) * Math.min(1, dt * 6);
    const fov = baseFov - (wide ? 16 : 15) * zoom;
    if (Math.abs(fov - camera.fov) > 0.001) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const reticle = 1 - 2 * sightHeight(p.mode);
    if (zoom > 0) {
      const pitch = angle - Math.atan(reticle * Math.tan((baseFov * Math.PI) / 360));
      // A steep pitch still needs a convergence point in front of the captain.
      const range = Math.max(focusDistance, (boom + 0.4) / Math.cos(pitch));
      const forward = range * Math.cos(pitch) - boom;
      aim.set(p.x + sn * forward, aim.y + slope * boom - Math.sin(pitch) * range, p.z - cs * forward);
      camera.lookAt(aim);
      camera.rotateX(-Math.atan(reticle * Math.tan((fov * Math.PI) / 360)));
    } else camera.lookAt(aim);
    camera.updateMatrixWorld();
    sight.setFromCamera(crosshair.set(0, reticle), camera);
    return sight.ray;
  }

  return { camera, cameraRay, overhead };
}
