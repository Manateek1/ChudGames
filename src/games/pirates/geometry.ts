import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Surface = "plain" | "timber" | "plaster" | "stone" | "metal" | "leaf" | "glass";
export type Materials = Record<Surface, T.MeshStandardMaterial>;
export type V = [number, number, number];
export const seaBlue = 0x102f47,
  ink = 0x17212b,
  cream = 0xffedcb,
  wood = 0x8f593b,
  steel = 0x939da1;
export function materials() {
  const white = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const mat = (roughness: number, metalness = 0, map: T.Texture | null = null) =>
    new T.MeshStandardMaterial({ vertexColors: true, roughness, metalness, map });
  const paint: Materials = {
    plain: mat(0.8),
    metal: mat(0.48, 0.18, white),
    plaster: mat(0.93, 0, white),
    timber: mat(0.82, 0, white),
    stone: mat(0.95, 0, white),
    leaf: mat(0.75),
    glass: mat(0.18, 0.2),
  };
  paint.leaf.side = T.DoubleSide;
  paint.leaf.alphaTest = 0.48;
  paint.glass.transparent = true;
  paint.glass.opacity = 0.54;
  let dead = false;
  const image = new Image();
  image.onload = () => {
    if (dead) return;
    const size = image.width / 2;
    const maps = ["timber", "plaster", "stone", "metal"] as const;
    maps.forEach((id, i) => {
      const c = document.createElement("canvas");
      c.width = c.height = 512;
      c.getContext("2d")?.drawImage(
        image,
        (i % 2) * size + 3,
        Math.floor(i / 2) * size + 3,
        size - 6,
        size - 6,
        0,
        0,
        512,
        512,
      );
      const texture = new T.CanvasTexture(c);
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.anisotropy = 4;
      texture.colorSpace = T.SRGBColorSpace;
      paint[id].map = texture;
      paint[id].needsUpdate = true;
    });
  };
  image.src = "/pirates/surface.webp";
  const palm = new T.TextureLoader().load("/pirates/palm.webp");
  palm.colorSpace = T.SRGBColorSpace;
  paint.leaf.map = palm;
  return {
    paint,
    dispose: () => {
      dead = true;
      image.onload = null;
      white.dispose();
      for (const m of Object.values(paint)) {
        m.map?.dispose();
        m.dispose();
      }
    },
  };
}
const cube = new T.BoxGeometry();
const sphere = new T.SphereGeometry(0.5, 12, 9);
const rounded = new T.SphereGeometry(0.5, 18, 12);
const cylinders = new Map<string, T.CylinderGeometry>();
const matrix = new T.Matrix4(),
  normalMatrix = new T.Matrix3(),
  vec = new T.Vector3(),
  scale = new T.Vector3(),
  rot = new T.Quaternion(),
  euler = new T.Euler(),
  color = new T.Color();
// Bake static geometry per material and per neighborhood. The renderer can
// cull a block as one object, even with hundreds of window frames and rails.
const clampShade = (height: number, normal: number) =>
  Math.max(0.58, Math.min(1.14, 0.91 + 0.11 * normal + 0.09 * Math.tanh(height)));
class Batch {
  positions: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  uv: number[] = [];
  indices: number[] = [];
  add(
    g: T.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx: number,
    ry: number,
    rz: number,
    surface: Surface,
  ) {
    matrix.compose(vec.set(x, y, z), rot.setFromEuler(euler.set(rx, ry, rz, "YXZ")), scale.set(w, h, d));
    normalMatrix.getNormalMatrix(matrix);
    const { position: p, normal: n, uv } = g.attributes,
      offset = this.positions.length / 3;
    const tile = surface === "timber" ? 2.65 : surface === "plaster" ? 4 : 3;
    color.set(c);
    for (let i = 0; i < p.count; i++) {
      vec.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.positions.push(vec.x, vec.y, vec.z);
      vec.fromBufferAttribute(n, i).applyMatrix3(normalMatrix).normalize();
      this.normals.push(vec.x, vec.y, vec.z);
      const shade = clampShade(p.getY(i), vec.y);
      this.colors.push(color.r * shade, color.g * shade, color.b * shade);
      const u = uv?.getX(i) ?? 0,
        v = uv?.getY(i) ?? 0;
      if (g === cube) {
        this.uv.push(
          (u * (Math.abs(n.getX(i)) > 0.5 ? d : w)) / tile,
          (v * (Math.abs(n.getY(i)) > 0.5 ? d : h)) / tile,
        );
      } else this.uv.push(u, v);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.indices.push(offset + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.indices.push(offset + i);
  }
  mesh(mat: T.Material) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(this.normals, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.indices);
    const mesh = new T.Mesh(g, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
export class Model {
  groups = new Map<Surface, Batch>();
  add(
    g: T.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
    rx = 0,
    ry = 0,
    rz = 0,
    s: Surface = "plain",
  ) {
    if (!this.groups.has(s)) this.groups.set(s, new Batch());
    this.groups.get(s)!.add(g, c, x, y, z, w, h, d, rx, ry, rz, s);
  }
  box(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    s: Surface = "plain",
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    this.add(cube, c, x, y, z, w, h, d, rx, ry, rz, s);
  }
  cushion(c: number, x: number, y: number, z: number, w: number, h: number, d: number, r: number, rx = 0) {
    const g = new RoundedBoxGeometry(w, h, d, 1, r);
    this.add(g, c, x, y, z, 1, 1, 1, rx);
    g.dispose();
  }
  ball(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
    fine = false,
  ) {
    this.add(fine ? rounded : sphere, c, x, y, z, w, h, d, rx, ry, rz);
  }
  tube(
    c: number,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    r2 = r,
    rx = 0,
    ry = 0,
    rz = 0,
    n = 12,
  ) {
    const k = r2 / r + "-" + n;
    if (!cylinders.has(k)) cylinders.set(k, new T.CylinderGeometry(r2 / r, 1, 1, n));
    this.add(cylinders.get(k)!, c, x, y, z, r, h, r, rx, ry, rz);
  }
  line(c: number, a: V, b: V, r: number, n = 8) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    this.tube(
      c,
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      r,
      Math.hypot(dx, dy, dz),
      r,
      Math.atan2(Math.hypot(dx, dz), dy),
      Math.atan2(dx, dz),
      0,
      n,
    );
  }
  finish(paint: Materials, parent = new T.Group()) {
    for (const [id, b] of this.groups) parent.add(b.mesh(paint[id]));
    this.groups.clear();
    return parent;
  }
}
export function crate(m: Model, x: number, y: number, z: number, c = 0xb5814f) {
  m.box(c, x, y + 0.32, z, 0.89, 0.64, 0.66, "timber");
  for (const side of [-0.31, 0.31]) m.box(ink, x + side, y + 0.32, z, 0.045, 0.655, 0.676);
  m.box(cream, x, y + 0.32, z + 0.333, 0.33, 0.19, 0.01);
}
export function disposeGeometry(obj: T.Object3D) {
  obj.traverse((o) => {
    if (o instanceof T.Mesh) o.geometry.dispose();
  });
}
