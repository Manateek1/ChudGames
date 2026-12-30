import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { aimShot, sightHeight } from "./aim";
import { createChaseCamera } from "./camera";
import { enemy, start } from "./empire";
import { neutral, Voyage } from "./simulation";
import { seaHeight } from "./swell";
import { distance, pointOnDeck, skiff, solid } from "./world";

function setup(aspect: number) {
  const s = start("Sagal");
  Object.assign(s.player, { x: -18, y: 1, z: 25, yaw: Math.PI });
  s.enemies = [enemy(-18, 33, "rival")];
  const v = new Voyage(s);
  const { camera, cameraRay, overhead } = createChaseCamera(v, false);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  cameraRay(1);
  const project = (height: number) => {
    const p = s.player;
    return new Vector3(p.x, p.y + height, p.z).project(camera);
  };
  return { s, v, cameraRay, camera, project, overhead };
}

describe("centered chase camera", () => {
  it.each([1470 / 779, 844 / 390, 390 / 844])("frames the captain below the sight at aspect %s", (aspect) => {
    const { s, v, cameraRay, camera, project } = setup(aspect);
    const ray = cameraRay(0);
    expect(aimShot(s, ray, 32).target).toBe(s.enemies[0]);
    expect(project(0).y).toBeGreaterThan(-1);
    for (const yaw of [0, 0.92, -Math.PI / 2, Math.PI]) {
      v.heading = yaw;
      for (const velocity of [0, 0.05, -2]) {
        v.jumpSpeed = velocity;
        const shot = cameraRay(0).at(12, new Vector3()).project(camera);
        expect(shot.x).toBeCloseTo(0);
        expect(shot.y).toBeCloseTo(1 - 2 * sightHeight("foot"));
        const head = project(velocity ? 1.76 : 1.84);
        expect(head.x).toBeCloseTo(0);
        expect(head.y).toBeLessThan(shot.y - 0.07);
        expect(head.z).toBeGreaterThan(-1);
      }
    }
  });

  it("keeps the sight clear at the apex of a jump under a roadside awning", () => {
    const { s, v, cameraRay, project, overhead } = setup(844 / 390);
    v.heading = Math.PI / 2;
    Object.assign(s.player, { x: -23.15, y: 2.24, z: 24 });
    v.jumpSpeed = 0.05;
    cameraRay(1 / 60);
    expect(project(1.76).y).toBeLessThan(1 - 2 * sightHeight("foot") - 0.1);
    expect(overhead.distanceToPoint(new Vector3(-23.78, 3.8, 24))).toBeLessThan(0);
    expect(overhead.distanceToPoint(new Vector3(-20, 3.8, 24))).toBeGreaterThan(0);
  });

  it("shows the stern rail at the helm and clears it when stepping onto the deck", () => {
    const { v, cameraRay, overhead, project } = setup(16 / 9);
    const rail = new Vector3(v.s.boat.x, 3, v.s.boat.z + 1.53);
    v.steer();
    cameraRay(1);
    expect(overhead.distanceToPoint(rail)).toBeGreaterThan(0);
    v.leaveHelm();
    cameraRay(1 / 60);
    expect(overhead.distanceToPoint(rail)).toBeLessThan(0);
    expect(project(1.8).x).toBeCloseTo(0);
  });

  it("pulls in at a wall and eases back along the same line", () => {
    const { s, v, camera, cameraRay, project } = setup(16 / 9);
    const p = s.player;
    const free = distance(camera.position, p);
    v.heading = Math.PI / 2;
    p.x = -24;
    cameraRay(1 / 60);
    const restricted = distance(camera.position, p);
    expect(solid(camera.position)).toBe(false);
    expect(restricted).toBeLessThan(2);
    expect(project(1.8).x).toBeCloseTo(0);
    p.x = -18;
    cameraRay(0);
    expect(distance(camera.position, p)).toBeCloseTo(restricted);
    cameraRay(1 / 60);
    expect(distance(camera.position, p)).toBeGreaterThan(restricted);
    expect(distance(camera.position, p)).toBeLessThan(free);
    expect(project(1.8).x).toBeCloseTo(0);
  });
});

describe("hold to aim", () => {
  it.each([1470 / 779, 390 / 844])(
    "zooms to the right shoulder and keeps the shot on target at aspect %s",
    (aspect) => {
      const { s, v, camera, cameraRay, project } = setup(aspect);
      const start = camera.position.clone(),
        normal = camera.fov;
      // A forgiving hit can lie slightly off the ray, especially in portrait.
      // Zoom should preserve the original line of sight at that depth.
      const initial = cameraRay(0);
      const depth = initial.origin.distanceTo(aimShot(s, initial, 32).to);
      const underSight = initial.at(depth, new Vector3());
      v.sight = () => cameraRay(0);
      const dt = 1 / 60;
      let prev = normal;
      for (let i = 0; i < 15; i++) {
        v.step(dt, { ...neutral, aim: true }, 0);
        const ray = cameraRay(dt);
        expect(camera.fov).toBeLessThanOrEqual(prev);
        expect(ray.distanceToPoint(underSight)).toBeLessThan(0.001);
        expect(aimShot(s, ray, 32).target).toBe(s.enemies[0]);
        prev = camera.fov;
      }
      expect(v.events).toEqual([]);
      expect(camera.fov).toBeLessThan(normal - 10);
      expect(project(1.7).x).toBeLessThan(-0.2);
      expect(distance(s.player, camera.position)).toBeLessThan(3);
      v.step(dt, { ...neutral, aim: true, fire: true }, 0);
      expect(s.enemies[0].hp).toBe(39);
      v.step(dt, neutral, 0);
      cameraRay(dt);
      expect(camera.fov).toBeGreaterThan(prev);
      expect(camera.fov).toBeLessThan(normal);
      for (let i = 0; i < 15; i++) cameraRay(dt);
      expect(camera.fov).toBeCloseTo(normal);
      expect(camera.position.distanceTo(start)).toBeLessThan(0.001);
      expect(project(1.7).x).toBeCloseTo(0);
    },
  );

  it("cancels the shoulder view on pause and never zooms the helm", () => {
    const { v, camera, cameraRay, project } = setup(16 / 9);
    v.step(1 / 60, { ...neutral, aim: true }, 0);
    cameraRay(0.3);
    expect(project(1.7).x).toBeLessThan(-0.2);
    v.panel = "Pause";
    cameraRay(0.01);
    expect(project(1.7).x).toBeCloseTo(0);
    v.panel = null;
    v.steer();
    v.step(1 / 60, { ...neutral, aim: true }, 0);
    cameraRay(1);
    expect(v.aiming).toBe(false);
    expect(camera.fov).toBeCloseTo(53);
    expect(project(1.7).x).toBeCloseTo(0);
  });

  it("keeps the shoulder clear of a wall even at a steep pitch", () => {
    const { s, v, camera, cameraRay } = setup(16 / 9);
    s.player.x = -25.55;
    v.pitch = 1.03;
    v.step(1 / 60, { ...neutral, aim: true }, 0);
    const ray = cameraRay(0.3);
    expect(solid(camera.position, 0)).toBe(false);
    expect(ray.direction.z).toBeGreaterThan(0);
  });

  it("keeps the swimmer's camera above a passing wave and outside the skiff", () => {
    const { s, v, camera, cameraRay } = setup(16 / 9);
    Object.assign(s.player, { mode: "swim", x: 74, z: 33 });
    v.pitch = -0.21;
    for (let i = 0; i < 100; i++) {
      s.time = i * 0.3;
      v.step(1 / 60, { ...neutral, aim: i % 35 < 18 }, 0);
      cameraRay(1 / 30);
      expect(camera.position.y).toBeGreaterThan(
        seaHeight(camera.position.x, camera.position.z, s.time) + 0.3,
      );
    }
    Object.assign(s.player, { x: s.boat.x, z: s.boat.z + 4.6 });
    v.step(1 / 60, { ...neutral, aim: true }, 0);
    cameraRay(0.3);
    expect(pointOnDeck(s.boat, camera.position, skiff)).toBe(false);
  });
});
