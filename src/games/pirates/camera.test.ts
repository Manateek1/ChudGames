import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { aimShot, sightHeight } from "./aim";
import { createChaseCamera } from "./camera";
import { enemy, start } from "./empire";
import { Voyage } from "./simulation";
import { distance, solid } from "./world";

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
