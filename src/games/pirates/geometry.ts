import * as T from "three";
import { textures, imageSource, previewMap } from "./textures";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Surface =
  | "plain"
  | "overhead"
  | "timber"
  | "plaster"
  | "stone"
  | "metal"
  | "leaf"
  | "glass"
  | "enamel"
  | "facade"
  | "cotton"
  | "woven"
  | "leather"
  | "chrome"
  | "badge"
  | "shade";
export type Materials = Record<Surface, T.MeshStandardMaterial>;
export type V = [number, number, number];
export const seaBlue = 0x235368,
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
    overhead: mat(0.87),
    metal: mat(0.48, 0.18, white),
    plaster: mat(0.93, 0, white),
    timber: mat(0.82, 0, white),
    stone: mat(0.95, 0, white),
    leaf: mat(0.75, 0, previewMap("palms")),
    glass: mat(0.15, 0.32),
    chrome: mat(0.24, 0.56),
    facade: mat(0.96, 0, previewMap("walls")),
    cotton: mat(0.96, 0, white),
    woven: mat(0.88, 0, white),
    leather: mat(0.69, 0, white),
    enamel: mat(0.34, 0.19, white),
    badge: mat(0.61),
    shade: mat(1),
  };
  const contact = document.createElement("canvas");
  contact.width = contact.height = 96;
  const pen = contact.getContext("2d")!;
  const gradient = pen.createRadialGradient(48, 48, 0, 48, 48, 48);
  gradient.addColorStop(0, "#100904b8");
  gradient.addColorStop(0.4, "#140e0969");
  gradient.addColorStop(1, "#19120c00");
  pen.fillStyle = gradient;
  pen.fillRect(0, 0, 96, 96);
  paint.shade.map = new T.CanvasTexture(contact);
  paint.shade.transparent = true;
  paint.shade.depthWrite = false;
  paint.woven.side = T.DoubleSide;
  paint.leaf.side = T.DoubleSide;
  paint.leaf.alphaTest = 0.48;
  paint.glass.transparent = true;
  paint.glass.opacity = 0.54;
  const cancel: (() => void)[] = [];
  function loadMap(material: T.MeshStandardMaterial, url: string, anisotropy: number) {
    cancel.push(
      imageSource(url, (image) => {
        const map = new T.Texture(image);
        map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = anisotropy;
        map.needsUpdate = true;
        material.map?.dispose();
        material.map = map;
      }),
    );
  }
  loadMap(paint.facade, textures.walls, 8);
  loadMap(paint.leaf, textures.palms, 1);
  const badge = document.createElement("canvas");
  badge.width = 512;
  badge.height = 128;
  const ctx = badge.getContext("2d")!;
  ctx.fillStyle = "#dfad60";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#12343f";
  ctx.fillRect(4, 4, 504, 120);
  ctx.fillStyle = "#ffebbe";
  ctx.textAlign = "center";
  ctx.font = "bold 68px Georgia";
  ctx.fillText("D A B A Y L", 256, 72, 460);
  ctx.font = "bold 25px sans-serif";
  ctx.fillText("M U Q D I S H O", 256, 108);
  paint.badge.map = new T.CanvasTexture(badge);
  paint.badge.map.colorSpace = T.SRGBColorSpace;
  paint.badge.map.anisotropy = 4;
  // Soft sky above the horizon and darker sea below it, with strong
  // grazing highlights on wet paint and hardware.
  for (const id of ["enamel", "glass", "chrome"] as const) {
    const mat = paint[id];
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
        vec3 eyeDir=normalize(vViewPosition);
        vec3 refl=inverseTransformDirection(reflect(-eyeDir,normal),viewMatrix);
        float edge=pow(1.-abs(dot(eyeDir,normal)),3.);
        vec3 lightBand=mix(vec3(.012,.055,.072),vec3(.74,.88,.97),smoothstep(-.12,.15,refl.y));
        lightBand=mix(lightBand,vec3(.19,.38,.50),smoothstep(.18,1.,refl.y));
        float shine=pow(max(dot(normalize(vec3(.41,.23,-.88)),refl),0.),25.);
        outgoingLight+=lightBand*(.032+.24*edge+.23*metalnessFactor)+vec3(1.,.66,.26)*shine*.68;
        #include <opaque_fragment>
      `,
      );
    };
  }
  const load = (url: string, maps: Surface[]) => {
    for (const id of maps)
      if (id === "cotton" || id === "timber" || id === "stone") paint[id].bumpMap = white;
    const ready = (image: HTMLImageElement) => {
      const size = image.width / 2;
      maps.forEach((id, i) => {
        const c = document.createElement("canvas");
        c.width = c.height = 512;
        c.getContext("2d")?.drawImage(
          image,
          (i % 2) * size + 4,
          Math.floor(i / 2) * size + 4,
          size - 8,
          size - 8,
          0,
          0,
          512,
          512,
        );
        const texture = new T.CanvasTexture(c);
        texture.wrapS = texture.wrapT =
          id === "timber" || id === "stone" ? T.RepeatWrapping : T.MirroredRepeatWrapping;
        texture.anisotropy = 4;
        texture.colorSpace = T.SRGBColorSpace;
        paint[id].map = texture;
        if (id === "cotton" || id === "timber" || id === "stone") {
          paint[id].bumpMap = texture;
          paint[id].bumpScale = id === "cotton" ? 0.008 : 0.033;
        }
        paint[id].needsUpdate = true;
      });
    };
    cancel.push(imageSource(url, ready));
  };
  load(textures.surfaces, ["timber", "plaster", "stone", "metal"]);
  load(textures.clothes, ["cotton", "enamel", "woven", "leather"]);
  return {
    paint,
    dispose: () => {
      for (const stop of cancel) stop();
      white.dispose();
      for (const m of Object.values(paint)) {
        m.map?.dispose();
        m.dispose();
      }
    },
  };
}
const shadowQuad = new T.PlaneGeometry(1, 1);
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
      if (
        g === cube &&
        surface !== "badge" &&
        surface !== "leather" &&
        surface !== "cotton" &&
        surface !== "woven"
      ) {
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
    // The batch already contains its local transforms. Only its parent moves.
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = mesh.receiveShadow = !mat.transparent;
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
    this.add(cube, c, x, y, z, w, h, d, rx, ry, rz, c === steel && s === "plain" ? "chrome" : s);
  }
  cushion(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r: number,
    rx = 0,
    s: Surface = "plain",
  ) {
    const g = new RoundedBoxGeometry(w, h, d, 1, r);
    this.add(g, c, x, y, z, 1, 1, 1, rx, 0, 0, s);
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
    s: Surface = "plain",
  ) {
    this.add(fine ? rounded : sphere, c, x, y, z, w, h, d, rx, ry, rz, s);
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
    s: Surface = "plain",
  ) {
    if (c === steel && s === "plain") s = "chrome";
    const k = r2 / r + "-" + n;
    if (!cylinders.has(k)) cylinders.set(k, new T.CylinderGeometry(r2 / r, 1, 1, n));
    this.add(cylinders.get(k)!, c, x, y, z, r, h, r, rx, ry, rz, s);
  }
  line(c: number, a: V, b: V, r: number, n = 8, surface: Surface = "plain") {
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
      surface,
    );
  }
  shade(x: number, y: number, z: number, w: number, d: number) {
    this.add(shadowQuad, 0xffffff, x, y, z, w, d, 1, -Math.PI / 2, 0, 0, "shade");
  }
  finish(paint: Materials, parent = new T.Group()) {
    for (const [id, b] of this.groups) parent.add(b.mesh(paint[id]));
    this.groups.clear();
    return parent;
  }
}
export function crate(m: Model, x: number, y: number, z: number, c = 0xb5814f) {
  m.shade(x, y + 0.008, z, 1.56, 1.27);
  m.box(c, x, y + 0.32, z, 0.89, 0.64, 0.66, "timber");
  for (const side of [-0.31, 0.31]) m.box(ink, x + side, y + 0.32, z, 0.045, 0.655, 0.676);
  m.box(cream, x, y + 0.32, z + 0.333, 0.33, 0.19, 0.01);
}
export function disposeGeometry(obj: T.Object3D) {
  obj.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Points) o.geometry.dispose();
  });
}
