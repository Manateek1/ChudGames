import * as T from "three";
import type { FarmObject } from "./buildings";
import type { fishSchools } from "./carpModels";

export type MapSelection = { id: FarmObject; x: number; y: number };
export type Pick = { id: FarmObject; point: T.Vector3; fish?: T.InstancedMesh; instance?: number };
export function instancePosition(mesh: T.InstancedMesh, index: number, out: T.Vector3, matrix: T.Matrix4) {
  mesh.getMatrixAt(index, matrix);
  return out.setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld);
}

// Cast through the frame the player pressed, including opaque scenery so a roof
// or bank can shield a target behind it. Screen-space tolerance is for fish on open water.
export function pickFarm(
  scene: T.Scene,
  camera: T.Camera,
  schools: ReturnType<typeof fishSchools>,
  water: T.Mesh,
  x: number,
  y: number,
  width: number,
  height: number,
  touch: boolean,
): Pick | "water" | null {
  const ray = new T.Raycaster();
  ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), camera);
  const meshes: T.Mesh[] = [];
  scene.traverseVisible((obj) => {
    if (obj instanceof T.Mesh && obj.material.depthWrite && !obj.userData.ignorePick) meshes.push(obj);
  });
  for (const { body, tail } of schools) {
    body.computeBoundingSphere();
    tail.computeBoundingSphere();
  }
  const hit = ray.intersectObjects(meshes, false)[0];
  if (!hit) return null;
  const matrix = new T.Matrix4();
  const school = schools.find((s) => s.body === hit.object || s.tail === hit.object);
  if (school && hit.instanceId !== undefined) {
    return { id: school.id, fish: school.body, instance: hit.instanceId, point: hit.point };
  }
  for (let object: T.Object3D | null = hit.object; object; object = object.parent) {
    if (object.userData.farmObject) return { id: object.userData.farmObject, point: hit.point };
  }
  if (hit.object !== water) return null;
  let nearest: Pick | "water" = "water",
    distance = touch ? 17 : 6;
  for (const { id, body } of schools) {
    for (let i = 0; i < body.count; i++) {
      const point = instancePosition(body, i, new T.Vector3(), matrix);
      const screen = point.clone().project(camera);
      const gap = Math.hypot(((screen.x + 1) / 2 - x) * width, ((1 - screen.y) / 2 - y) * height);
      if (gap < distance) {
        distance = gap;
        nearest = { id, point, fish: body, instance: i };
      }
    }
  }
  return nearest;
}
