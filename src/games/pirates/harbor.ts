import * as T from "three";
import { Model, cream, ink, seaBlue, steel, wood, crate, type Materials } from "./geometry";
import { blocks, docks, house, manor, islands, locations, walls, airfield, type Box } from "./world";

const paintwork = [0xedd8b5, 0xe4e5cf, 0xfaf1e0, 0xf3c9a0, 0xfffbe5, 0xdfb18e, 0xe3e7dc];
const awnings = [0xc03c23, 0x167478, 0xdf943a, 0x295588];
// Each elevation samples a different quarter of the wall atlas. Relief,
// shutters, balconies, awnings and rooflines are independent of the texture.
function elevation(
  m: Model,
  tile: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  yaw: number,
  tint: number,
) {
  const face = new T.PlaneGeometry(1, 1);
  const uv = face.attributes.uv;
  for (let i = 0; i < 4; i++)
    uv.setXY(
      i,
      (tile % 2) * 0.5 + 0.006 + uv.getX(i) * 0.488,
      (tile < 2 ? 0.5 : 0) + 0.006 + uv.getY(i) * 0.488,
    );
  m.add(face, tint, x, y, z, w, h, 1, 0, yaw, 0, "facade");
  face.dispose();
}
function building(m: Model, b: Box & { h: number }, seed: number) {
  const { x, z, w, d } = b;
  const h = 7.6 + (b.h - 6) * 0.5 + Math.sin(seed * 2.8) * 0.6;
  const tile = (seed + Math.floor(seed / 9)) % 4;
  const edge = x + w * 0.5,
    top = h + 1;
  const plaster = paintwork[seed % paintwork.length];
  const tint = [0xfff7e2, 0xfde2ca, 0xe3ede7, 0xfffefa, 0xf8ead1, 0xf8f6ee][seed % 6];
  const trim = tile === 1 ? 0x754337 : 0xffe7c4;
  const half = h * 0.5 + 1;
  m.box(plaster, x, half, z, w - 0.08, h, d - 0.08, "plaster");
  elevation(m, tile, edge, half, z, d, h, Math.PI / 2, tint);
  elevation(m, (tile + 2) % 4, x - w / 2, half, z, d, h, -Math.PI / 2, tint);
  for (const sign of [-1, 1]) {
    elevation(
      m,
      (tile + (sign === 1 ? 1 : 3)) % 4,
      x,
      half,
      z + (sign * d) / 2,
      w,
      h,
      sign === 1 ? 0 : Math.PI,
      tint,
    );
    m.box(plaster, edge, half, z + sign * (d / 2 - 0.12), 0.27, h, 0.31, "plaster");
  }
  // A projecting cornice, parapet and low coping cast distinct contact shadows.
  m.box(cream, x, top + 0.035, z, w + 0.49, 0.21, d + 0.49, "plaster");
  m.box(plaster, x, top + 0.41, z, w, 0.63, d, "plaster");
  m.box(cream, x, top + 0.76, z, w + 0.29, 0.16, d + 0.29);
  m.box(0x9e815e, x, top + 0.856, z, w - 0.52, 0.04, d - 0.52, "stone");
  for (const level of [0.352, 0.678])
    m.box(trim, edge + 0.075, 1 + h * level, z, 0.27, 0.13, d + 0.12, "plaster");
  if (tile === 2 || tile === 1) {
    for (const k of [-1, 0, 1]) {
      const center = z + k * d * 0.32;
      const width = tile === 2 ? 2.46 : k ? 3.1 : 5.4;
      const y = 1 + h * 0.68;
      m.box(trim, edge + 0.42, y, center, 0.96, 0.17, width + 0.28, "timber");
      m.box(ink, edge + 0.92, y + 0.83, center, 0.065, 0.074, width);
      m.box(ink, edge + 0.92, y + 0.27, center, 0.044, 0.044, width);
      for (let j = 0; j <= 9; j++)
        m.box(ink, edge + 0.92, y + 0.44, center + width * (j / 9 - 0.5), 0.035, 0.82, 0.039);
      for (const sign of [-1, 1])
        m.box(ink, edge + 0.49, y + 0.83, center + sign * width * 0.5, 0.91, 0.065, 0.064);
    }
  } else {
    const arches = tile === 0 ? 5 : 3;
    for (let j = 0; j <= arches; j++) {
      m.box(cream, edge + 0.04, 1 + h * 0.844, z + d * (j / arches - 0.5), 0.19, h * 0.31, 0.16, "plaster");
    }
  }
  if (seed % 3 !== 1) {
    const color = awnings[(seed + 1) % 4];
    const y = h * 0.35 + 1,
      length = seed % 2 ? 5.6 : 12.8;
    const offset = z + (seed % 2 ? 2.2 : 0);
    m.box(color, edge + 1.05, y - 0.21, offset, 2.48, 0.096, length, "overhead", 0, 0, -0.235);
    m.box(color, edge + 2.22, y - 0.62, offset, 0.085, 0.31, length, "overhead");
    m.box(cream, edge + 2.272, y - 0.704, offset, 0.015, 0.038, length, "overhead");
    for (const side of [-1, 1]) {
      m.tube(
        wood,
        edge + 2.18,
        0.5 + (y - 0.5) * 0.5,
        offset + side * (length * 0.5 - 0.12),
        0.051,
        y - 1.41,
      );
      m.box(
        wood,
        edge + 1.05,
        y - 0.41,
        offset + side * (length * 0.5 - 0.12),
        2.45,
        0.09,
        0.079,
        "overhead",
        0,
        0,
        -0.236,
      );
    }
  }
  if (seed % 3 === 0) {
    m.tube(0x394d4f, x + 3, top + 1.79, z - 4, 1.06, 1.93);
    for (const y of [1.11, 1.65, 2.25, 2.73]) m.tube(ink, x + 3, top + y, z - 4, 1.1, 0.068);
    m.line(ink, [x, top, z], [x, top + 4.4, z], 0.041);
    m.line(ink, [x, top + 4.12, z - 1.8], [x, top + 4.12, z + 1.8], 0.035);
  } else if (seed % 3 === 1) {
    m.box(plaster, x - 2, top + 1.82, z, 5.5, 2.2, 6.3, "plaster");
    m.box(cream, x - 2, top + 2.96, z, 6, 0.2, 6.81);
    for (let j = 0; j < 5; j++)
      m.box(0x2c414d, x - 2, top + 3.62, z - 2.1 + j * 1.05, 3.31, 0.09, 0.985, "glass", 0, 0, -0.29);
  } else {
    for (let j = 0; j < 9; j++) m.box(trim, edge - 0.1, top + 1, z - 7.18 + j * 1.81, 0.37, 0.6, 0.51);
  }
  if (x === -33 || seed % 5 === 0) {
    // Rooftop receivers, condensers and pipes interrupt the skyline.
    m.tube(ink, edge - 1, top + 1.45, z + 3, 0.048, 1.53);
    m.ball(0xf6efd8, edge - 1, top + 2.2, z + 3, 1.45, 0.24, 1.42, 0.66, 0.12, 0.29);
    m.box(0xddccad, edge + 0.28, 1 + h * 0.62, z + 2.2, 0.58, 0.68, 1.19, "enamel");
    m.tube(0x453f3a, edge + 0.59, 1 + h * 0.62, z + 1.99, 0.256, 0.046, 0.256, 0, 0, Math.PI * 0.5);
    for (let k = -2; k <= 2; k++)
      m.box(0x908982, edge + 0.62, 1 + h * 0.62 + k * 0.079, z + 1.99, 0.02, 0.018, 0.38);
    m.tube(0xb9a784, edge + 0.112, half, z + 2.97, 0.052, h);
  }
}

function tower(m: Model, x: number, z: number, h: number) {
  m.tube(0xe8c493, x, h * 0.5, z, 2.09, h, 1.48, 0, 0.4, 0, 8, "plaster");
  m.tube(cream, x, h + 1.48, z, 1.01, 3.21, 0.94, 0, 0, 0, 12, "plaster");
  for (const y of [h - 4.55, h - 4.28, h - 0.36, h, h + 3.01]) {
    const r = y > h ? 1.3 : y < h - 1 ? 1.84 : 2.02;
    m.tube(cream, x, y, z, r, 0.195, r, 0, 0, 0, 16);
  }
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6,
      c = Math.cos(a),
      s = Math.sin(a);
    m.tube(cream, x + c * 1.91, h + 0.42, z + s * 1.91, 0.074, 0.93);
    m.tube(0x795c44, x + c * 1.029, h + 1.68, z + s * 1.029, 0.151, 1.38);
    m.line(
      0x795c44,
      [x + c * 1.91, h + 0.87, z + s * 1.91],
      [x + 1.91 * Math.cos(a + Math.PI / 6), h + 0.87, z + 1.91 * Math.sin(a + Math.PI / 6)],
      0.051,
    );
  }
  m.ball(0x3e9391, x, h + 3.34, z, 2.31, 2.73, 2.31);
  m.tube(0xbe8540, x, h + 5.11, z, 0.112, 1.83, 0.018);
  m.ball(0xc79950, x, h + 5.22, z, 0.37, 0.37, 0.37);
}

function shelter(m: Model, b: Box, c: number) {
  const { x, z, w, d } = b;
  for (const wall of walls(b)) m.box(c, wall.x, 2.97, wall.z, wall.w, 3.94, wall.d, "plaster");
  m.box(cream, x, 5, z, w + 1, 0.3, d + 1);
  m.box(c, x, 5.53, z, w, 0.95, d, "plaster");
  m.box(wood, x, 1.015, z, w, 0.03, d, "timber");
  m.box(0x753b30, x, 1.04, z, 4.6, 0.05, 3.6);
  m.box(0x243238, x - 3, 1.69, z, 1.3, 1.38, 1.52);
  m.box(steel, x - 2.32, 1.69, z, 0.08, 0.99, 1.08);
  m.tube(ink, x - 2.22, 1.78, z, 0.2, 0.13, 0.2, 0, 0, Math.PI / 2);
  m.box(0x276966, x + w / 2 + 0.16, 4.3, z, 0.22, 0.9, 4);
  m.box(cream, x + w / 2 + 0.28, 4.33, z, 0.06, 0.47, 0.14);
  m.box(cream, x + w / 2 + 0.28, 4.33, z, 0.06, 0.14, 0.48);
  for (const a of [-1, 1]) {
    m.box(wood, x + w / 2, 2.5, z + a * 1.52, 0.56, 3.02, 0.17);
    m.box(0x367677, x + w / 2 + 0.23, 3, z + a * 3, 0.22, 1.7, 1.5);
    m.box(0xfbe1ac, x + w / 2 + 0.35, 3, z + a * 3, 0.05, 1.74, 0.1);
    crate(m, x - 2, 1, z + a * 2);
  }
}
function stall(m: Model, x: number, z: number, i: number) {
  const c = awnings[(i - 1) % 4];
  m.shade(x, 1.036, z, 6.1, 6.3);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) m.tube(wood, x + 1.35 * a, 2.34, z + 1.75 * b, 0.059, 2.68);
  for (let k = 0; k < 11; k++) {
    const color = k % 4 === 0 ? cream : c;
    m.box(color, x, 3.68, z - 2 + k * 0.4, 3.6, 0.085, 0.4, "overhead", 0, 0, -0.13);
    m.box(color, x + 1.78, 3.3, z - 2 + k * 0.4, 0.09, 0.34, 0.4, "overhead");
  }
  m.box(0xb57549, x + 0.2, 1.47, z, 1.28, 0.94, 3.55, "timber");
  m.box(wood, x + 0.2, 1.98, z, 1.42, 0.12, 3.72);
  for (let j = 0; j < 5; j++) {
    m.box(cream, x + 0.36, 2.12, z - 1.35 + j * 0.65, 0.72, 0.16, 0.57);
    for (let k = 0; k < 3; k++)
      m.ball(
        [0xd69412, 0xbf3b13, 0x6b902e][j % 3],
        x + 0.13 + k * 0.21,
        2.24,
        z - 1.35 + j * 0.65,
        0.25,
        0.26,
        0.39,
      );
  }
  crate(m, x + 0.5, 1, z + 2.53);
}
function palm(m: Model, x: number, z: number, h: number, phase: number) {
  const lean = 1.2 * Math.sin(phase);
  m.shade(x, 1.038, z, 2.67, 2.98);
  for (let i = 0; i < 10; i++) {
    const u = i * 0.1;
    m.tube(
      i % 2 ? 0x876444 : 0x72523c,
      x + lean * u,
      1 + h * (u + 0.05),
      z,
      0.235 - u * 0.1,
      h * 0.107,
      0.211 - u * 0.1,
      0,
      0,
      -lean / h,
      8,
    );
  }
  for (let i = 0; i < 16; i++) {
    const blade = new T.PlaneGeometry(1, 1, 7, 1);
    const p = blade.attributes.position,
      length = h * (0.46 + 0.097 * Math.sin(i * 2.4));
    for (let j = 0; j < p.count; j++) {
      const u = p.getX(j) + 0.5,
        v = p.getY(j);
      p.setXYZ(
        j,
        u * length,
        (Math.sin(u * 2.85) * 0.344 - (i % 5) * u * 0.157) * length + v * 0.57,
        v * length * 0.43,
      );
    }
    blade.computeVertexNormals();
    m.add(
      blade,
      [0x98bc83, 0xffdc98, 0xeadd92][i % 3],
      x + lean,
      h + 0.98,
      z,
      1,
      1,
      1,
      0,
      i * 2.4 + phase,
      0,
      "leaf",
    );
    blade.dispose();
  }
}
function piers(m: Model) {
  for (const { x, z, w, d } of docks) {
    m.box(0x9f7249, x, 0.76, z, w, 0.42, d, "timber");
    m.box(0xf9d6b4, x, 0.984, z, w, 0.03, d, "timber");
    for (let j = 0; j < 5; j++) {
      for (const k of [-1, 1]) {
        const px = 0.65 - j * 2.23,
          pz = z + k * 2.33;
        m.tube(0x9b795d, px, 0.49, pz, 0.17, 2.18, 0.154, 0, 0, 0, 14, "timber");
        m.shade(px, 1.011, pz, 0.9, 0.72);
        m.tube(0x423424, px, 1.493, pz, 0.163, 0.052);
        m.tube(0xd0ac86, px, 1.58, pz, 0.15, 0.014, 0.15, 0, 0, 0, 14, "timber");
        m.tube(0x66584b, px, 1.593, pz, 0.029, 0.017);
        for (let t = 0; t < 5; t++)
          m.tube(0xdfbf94, px, 1.066 + t * 0.048, pz, 0.183, 0.044, 0.18, 0.014, 0, 0, 16, "woven");
        if (j > 0) {
          m.line(0xbd915e, [px, 1.28, pz], [px + 1.115, 1.06, pz], 0.026);
          m.line(0xbd915e, [px + 1.115, 1.06, pz], [px + 2.23, 1.28, pz], 0.026);
        }
      }
    }
    for (let i = 0; i < 5; i++) {
      const loop = new T.TorusGeometry(0.189 + i * 0.045, 0.024, 6, 24);
      m.add(loop, 0xc99453, -1.58, 1.027, z - 1.51, 1.25, 0.79, 1, -Math.PI / 2, 0.29, 0, "woven");
      loop.dispose();
    }
    for (const k of [-1, 1]) {
      const tire = new T.TorusGeometry(0.32, 0.097, 7, 20);
      m.add(tire, 0x20292b, -3.15, 0.58, z + k * 2.58);
      tire.dispose();
      m.line(0xc6925a, [-3.18, 1.041, z + k * 2.28], [-3.18, 0.888, z + k * 2.63], 0.037);
      m.box(0x745035, -4, 0.853, z + 2.494 * k, 9.9, 0.11, 0.09, "timber");
    }
    crate(m, -5, 1, z + 1.55);
    crate(m, -6.15, 1, z + 1.55, 0x4f90a1);
    crate(m, -5.85, 1.64, z + 1.55);
  }
}
export function harbor(scene: T.Scene, paint: Materials) {
  const m = new Model();
  m.box(0x817b74, -78, -0.46, 0, 138, 2.9, 430, "stone");
  m.box(0xf1e7d4, -18, 1, 0, 17.98, 0.014, 429, "stone");
  m.box(0xeac799, -9.12, -0.25, 0, 0.25, 2.5, 432, "stone");
  for (let i = -40; i <= 40; i++)
    for (let j = 0; j < 5; j++) m.box(0xeee1ba, -18 - j * 22, 1.015, i * 5, 0.13, 0.01, 2.1);
  for (let z = -193; z <= 193; z += 12) {
    if (Math.abs(z) < 6) continue;
    m.tube(ink, -9.6, 1.39, z, 0.16, 0.76);
    m.tube(steel, -9.6, 1.8, z, 0.215, 0.09);
  }
  for (const [x, z, h] of [
    [-33, -72, 20],
    [-55, 48, 26],
    [-99, -144, 21],
    [-55, 144, 25],
  ])
    tower(m, x, z, h);
  promenade(m);
  piers(m);
  shelter(m, house, 0xe4be87);
  shelter(m, manor, 0xf5f2d5);
  for (const [i, l] of locations.entries()) if (i > 0 && i < 6) stall(m, l.x - 1.15, l.z, i);
  for (const i of [-1, 1]) {
    m.box(cream, airfield.x + i * 1.5, 1.015, airfield.z, 0.62, 0.02, 6);
  }
  m.box(cream, airfield.x, 1.015, airfield.z, 3, 0.02, 0.65);
  scene.add(m.finish(paint));
  // Keep batches on a single street. Across a row boundary consecutive
  // entries in blocks can actually be almost 400 metres apart.
  const districts = [];
  for (let i = 0; i < blocks.length; ) {
    const batch = new Model();
    const { x, z } = blocks[i];
    while (i < blocks.length && blocks[i].x === x && blocks[i].z <= z + 96) {
      building(batch, blocks[i], i * 3 + 2);
      i++;
    }
    const group = batch.finish(paint);
    const detail = group.children.filter(
      (child) =>
        child instanceof T.Mesh && child.material !== paint.facade && child.material !== paint.plaster,
    );
    scene.add(group);
    districts.push({ group, detail, x, from: z, to: blocks[i - 1].z });
  }
  for (let i = -10; i <= 10; i++) {
    if (!i) continue;
    palm(m, -14 + Math.sin(i * 3.6) * 1.2, i * 17.9, 6.9 + Math.sin(i * 4.5) * 1.6, i * 5);
    palm(m, -38 + Math.sin(i), i * 24 + 11, 6 + Math.sin(i), i);
  }
  scene.add(m.finish(paint));
  for (const [i, a] of islands.entries()) {
    shoal(m, a.x, a.z, a.r);
    scene.add(m.finish(paint));
    for (let k = 0; k < 13; k++) {
      const angle = k * 2.4 + i * 4,
        r = a.r * (0.57 + 0.22 * Math.sin(k * 2.7));
      palm(m, a.x + Math.cos(angle) * r, a.z + Math.sin(angle) * r, 6.7 + Math.sin(k * 3.5) * 2.5, k);
    }
    if (i === 1) {
      m.box(cream, a.x, 4, a.z, 11, 6, 12, "plaster");
      m.box(wood, a.x, 7, a.z, 13, 0.5, 14);
      for (const side of [-4, 0, 4]) m.box(seaBlue, a.x - 5.55, 3, a.z + side, 0.15, 4, 2);
    } else {
      m.tube(cream, a.x, 8, a.z, 2.6, 14, 1.65, 0, 0, 0, 18, "plaster");
      m.tube(0xab4226, a.x, 10, a.z, 2.11, 2, 1.99);
      m.tube(0xc04428, a.x, 5, a.z, 2.414, 1.9, 2.314, 0, 0, 0, 18, "enamel");
      m.tube(ink, a.x, 15, a.z, 2.44, 0.34);
      for (let j = 0; j < 16; j++) {
        const angle = (j * Math.PI) / 8;
        m.tube(ink, a.x + 2.31 * Math.cos(angle), 15.61, a.z + 2.31 * Math.sin(angle), 0.047, 0.98);
      }
      const rail = new T.TorusGeometry(2.31, 0.059, 6, 24);
      m.add(rail, ink, a.x, 16.12, a.z, 1, 1, 1, Math.PI / 2);
      rail.dispose();
      m.tube(0xffdc80, a.x, 16, a.z, 1.32, 1.85);
      m.tube(ink, a.x, 17.45, a.z, 1.88, 1.08, 0.18);
    }
    scene.add(m.finish(paint));
  }
  return districts;
}

function promenade(m: Model) {
  // Separate the carriageway, kerb and market from the sun-bleached seawall.
  m.box(0x535b5a, -18, 1.005, 0, 7.7, 0.013, 429, "stone");
  for (const side of [-1, 1]) {
    m.box(0xfff0cf, -18 + side * 3.53, 1.013, 0, 0.057, 0.006, 429);
    m.box(0xd6bf95, -18 + side * 3.92, 1.031, 0, 0.29, 0.098, 429, "stone");
  }
  for (let i = -12; i <= 12; i++) {
    const z = i * 15.9;
    if (Math.abs(z) < 7) continue;
    m.tube(ink, -10.34, 3.55, z, 0.066, 5.1, 0.035);
    m.tube(0x454b43, -10.34, 1.49, z, 0.146, 0.97, 0.11);
    m.line(ink, [-10.34, 5.93, z], [-11.32, 6.26, z], 0.042);
    m.line(ink, [-11.32, 6.26, z], [-11.97, 6.26, z], 0.042);
    m.cushion(0x514f46, -12, 6.235, z, 0.85, 0.116, 0.329, 0.049);
    m.box(cream, -12, 6.149, z, 0.73, 0.061, 0.26);
    m.shade(-10.34, 1.037, z, 1.47, 1.32);
    const start = i === -1 ? 31.8 : 15.9;
    if (i === 12) continue;
    for (let j = 0; j < 6; j++) {
      const y = (a: number) => 6.02 - Math.sin((a * Math.PI) / 6) * 0.57;
      m.line(
        0x3c3022,
        [-10.34, y(j), z + (start * j) / 6],
        [-10.34, y(j + 1), z + (start * (j + 1)) / 6],
        0.016,
        5,
      );
    }
  }
  for (let i = -20; i <= 20; i++) {
    const z = i * 9.82 + 4.16;
    if (Math.abs(z) < 6) continue;
    m.box(0xbca992, -8.96, 0.654, z, 0.296, 0.745, 0.65, "stone");
    const tire = new T.TorusGeometry(0.312, 0.105, 6, 15);
    m.add(tire, 0x252929, -8.685, 0.494, z, 1, 1, 1, 0.12, Math.PI / 2);
    tire.dispose();
    m.line(wood, [-9.07, 1.038, z], [-8.546, 0.81, z], 0.03);
    if (i % 3 !== 0) continue;
    for (const k of [-1, 1]) {
      m.tube(0x96603b, -22.94 + k * 0.384, 1.38, z, 0.352, 0.737, 0.323, 0, 0, 0, 10, "timber");
      for (const y of [1.171, 1.629]) m.tube(0x383837, -22.94 + k * 0.384, y, z, 0.355, 0.064);
    }
    m.shade(-22.94, 1.024, z, 3.194, 1.878);
  }
}

function shoal(m: Model, x: number, z: number, r: number) {
  // The beach approaches the collision radius with a sloping tidal shelf.
  m.tube(0xf9cd8a, x, -0.7, z, r + 3.3, 3.39, r - 0.82, 0, 0, 0, 52, "plaster");
  const rock = new T.IcosahedronGeometry(1, 1);
  const p = rock.attributes.position;
  for (let j = 0; j < p.count; j++) {
    const v = 1 + 0.164 * Math.sin(p.getX(j) * 9 + p.getZ(j) * 6 + p.getY(j) * 3);
    p.setXYZ(j, p.getX(j) * v, p.getY(j) * v, p.getZ(j) * v);
  }
  rock.computeVertexNormals();
  for (let j = 0; j < 44; j++) {
    const a = j * 2.4 + x,
      c = Math.cos(a),
      s = Math.sin(a);
    const size = 1.06 + 0.82 * Math.sin(j * 3.74);
    if (j % 4 !== 0)
      m.add(
        rock,
        [0x73665a, 0x97816a, 0x9f8f77][j % 3],
        x + (r - 0.36) * c,
        0.196,
        z + (r - 0.36) * s,
        size,
        size * 0.92,
        size * 1.47,
        a,
        0.41,
        0,
        "stone",
      );
    if (j % 3 === 0) continue;
    const radius = r * (0.42 + 0.34 * Math.sin(j * 3.75) ** 2);
    m.add(
      rock,
      [0x3d703e, 0x788844, 0x496d31][j % 3],
      x + radius * c,
      0.95,
      z + radius * s,
      1.422 * size,
      0.51 * size,
      size * 1.73,
      0,
      a,
      0,
    );
  }
  rock.dispose();
}
