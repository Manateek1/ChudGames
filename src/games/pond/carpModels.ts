import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MAX_LEVEL } from "./farm";
import { carp } from "./village";

const palettes = [
  ["#e59a20", "#ffda65", "#d67a23"],
  ["#93bfc4", "#f8f2cf", "#7bafad"],
  ["#577f98", "#b5c9ce", "#526f80"],
  ["#c47733", "#f1bd64", "#b76037"],
];
function geometry(species: number, tail: boolean) {
  const [back, belly, fin] = palettes[species];
  const parts: T.BufferGeometry[] = [];
  // Bake the anatomy once per species, then instance the whole school.
  function piece(
    g: T.BufferGeometry,
    tint: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
  ) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    geo.deleteAttribute("uv");
    geo.scale(w, h, d);
    geo.rotateY(angle);
    geo.translate(x, y, z);
    const rgb = new T.Color(tint),
      arr = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < arr.length; i += 3) rgb.toArray(arr, i);
    geo.setAttribute("color", new T.BufferAttribute(arr, 3));
    parts.push(geo);
  }
  function scale(c: string, x: number, y: number, z: number, w: number, h: number, d: number, a = 0) {
    const detail = Math.max(w, h, d) < 0.1 ? 6 : 10;
    piece(new T.SphereGeometry(0.5, detail, detail / 2 + 1), c, x, y, z, w, h, d, a);
  }
  if (tail) {
    for (const side of [-1, 1]) scale(fin, -0.13, 0.009, side * 0.077, 0.34, 0.045, 0.115, side * 0.6);
  } else {
    const girth = species === 2 ? 1.18 : 1;
    scale(belly, 0, 0, 0, 0.99, 0.23 * girth, 0.325 * girth);
    scale(back, -0.04, 0.045, 0, 0.88, 0.205 * girth, 0.314 * girth);
    scale(back, 0.36, 0.024, 0, species === 2 ? 0.45 : 0.37, 0.21 * girth, 0.27 * girth);
    scale(belly, 0.556, 0.015, 0, 0.1, 0.075, 0.12);
    scale(fin, -0.16, 0.15, 0, 0.34, 0.1, 0.037);
    for (const side of [-1, 1]) {
      scale(fin, 0.03, -0.001, side * 0.186, 0.3, 0.033, 0.105, side * 0.54);
      scale("#f2d7a3", 0.408, 0.083, side * 0.112 * girth, 0.07, 0.064, 0.066);
      scale("#253a38", 0.426, 0.093, side * 0.128 * girth, 0.043, 0.041, 0.041);
      for (let j = 0; j < 5; j++) scale(belly, 0.2 - j * 0.105, 0.123, side * 0.07, 0.043, 0.015, 0.032);
    }
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return merged;
}
export function fishSchools(scene: T.Scene) {
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.63 });
  return carp.map((s, i) => {
    const body = new T.InstancedMesh(geometry(i, false), material, MAX_LEVEL),
      tail = new T.InstancedMesh(geometry(i, true), material, MAX_LEVEL);
    body.frustumCulled = tail.frustumCulled = false;
    scene.add(body, tail);
    return { id: s.id, body, tail };
  });
}
