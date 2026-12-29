import * as T from "three";
import { Model, cream, ink, seaBlue, steel, wood, crate, type Materials } from "./geometry";
import { blocks, docks, house, manor, islands, locations, walls, airfield, type Box } from "./world";

const paintwork = [0xedd8b5, 0xe4e5cf, 0xfaf1e0, 0xf3c9a0, 0xfffbe5, 0xdfb18e, 0xe3e7dc];
const awnings = [0xc03c23, 0x167478, 0xdf943a, 0x295588];
function building(m: Model, b: Box & { h: number }, seed: number) {
  const { x, z, w, d, h } = b,
    c = paintwork[seed % 7],
    edge = x + w / 2;
  m.box(c, x, 1 + h / 2, z, w, h, d, "plaster");
  m.box(cream, x, h + 1, z, w + 0.54, 0.33, d + 0.54);
  m.box(c, x, h + 1.38, z, w - 0.1, 0.6, d - 0.1, "plaster");
  m.box(0xb09781, x, h + 1.69, z, w - 0.52, 0.04, d - 0.52);
  m.box(0xa28269, x, 1.35, z, w + 0.14, 0.7, d + 0.14, "stone");
  m.box(0x493a32, edge + 0.05, 2.27, z + 1.5, 0.13, 2.5, 1.78, "timber");
  m.box(0xede1be, edge + 0.5, 3.72, z + 1.5, 1.8, 0.13, 2.45);
  const floors = Math.floor(h / 3);
  for (let j = 0; j < floors; j++) {
    const y = 2.85 + j * 3.15;
    if (j > 0) m.box(cream, x, y - 1.67, z, w + 0.36, 0.19, d + 0.36);
    for (const sign of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const a = k * 3.45 - 5.15;
        const glass = (j + k + seed) % 4 === 1 ? 0x314e59 : 0x243438;
        if (j > 0 || sign < 0 || k !== 2) {
          m.box(glass, x + sign * (w / 2 + 0.038), y, z + a, 0.09, 1.76, 1.19);
          m.box(cream, x + sign * (w / 2 + 0.12), y - 0.88, z + a, 0.33, 0.13, 1.56);
          if (sign > 0 && x > -75) {
            m.box(0x967956, edge + 0.12, y, z + a, 0.12, 1.8, 0.075);
            if ((k + seed) % 3 === 0)
              for (const l of [-1, 1]) m.box(0x367775, edge + 0.07, y, z + a + l * 0.94, 0.14, 1.78, 0.55);
          }
        }
        m.box(glass, x + a, y, z + sign * (d / 2 + 0.04), 1.36, 1.76, 0.09);
        m.box(cream, x + a, y - 0.9, z + sign * (d / 2 + 0.1), 1.67, 0.12, 0.25);
      }
      if (j > 0 && seed % 3 !== 1) {
        m.box(0xe6d6b4, edge + 0.61, y - 1.12, z + sign * 3.4, 1.4, 0.2, 5.65);
        m.box(c, edge + 1.25, y - 0.7, z + sign * 3.4, 0.13, 0.78, 5.65, "plaster");
        m.box(cream, edge + 1.25, y - 0.27, z + sign * 3.4, 0.23, 0.1, 5.84);
      }
    }
  }
  if (seed % 2 === 0) {
    m.tube(0x4c6260, x + 3, h + 2.55, z - 4, 1.08, 1.88);
    m.tube(ink, x + 3, h + 3.5, z - 4, 0.75, 0.19);
    m.line(ink, [x, h + 1, z], [x, h + 4.9, z], 0.05);
  } else m.box(c, x - 3, h + 2.8, z - 3, 4, 2.5, 4, "plaster");
  if (x === -33) {
    m.box(awnings[seed % 4], edge + 1.4, 3.97, z, 3.15, 0.14, 13, "plain", 0, 0, -0.24);
    m.box(awnings[seed % 4], edge + 2.9, 3.47, z, 0.1, 0.36, 13);
    for (const side of [-5.8, 5.8]) m.tube(wood, edge + 2.85, 2.25, z + side, 0.055, 2.5);
    for (let k = 0; k < 12; k++) m.box(c, edge - 0.1, h + 1.94, z - 7.22 + k * 1.3, 0.6, 0.6, 0.78);
  }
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
  for (const a of [-1, 1])
    for (const b of [-1, 1]) m.tube(wood, x + 1.35 * a, 2.34, z + 1.75 * b, 0.059, 2.68);
  for (let k = 0; k < 11; k++) {
    const color = k % 4 === 0 ? cream : c;
    m.box(color, x, 3.68, z - 2 + k * 0.4, 3.6, 0.085, 0.4, "plain", 0, 0, -0.13);
    m.box(color, x + 1.78, 3.3, z - 2 + k * 0.4, 0.09, 0.34, 0.4);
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
  const lean = 0.58 * Math.sin(phase);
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
  for (let i = 0; i < 12; i++) {
    const blade = new T.PlaneGeometry(1, 1, 7, 1);
    const p = blade.attributes.position,
      length = h * (0.39 + 0.09 * Math.sin(i * 2.4));
    for (let j = 0; j < p.count; j++) {
      const u = p.getX(j) + 0.5,
        v = p.getY(j);
      p.setXYZ(
        j,
        u * length,
        (Math.sin(u * 2.55) * 0.29 - (i % 3) * u * 0.21) * length + v * 0.39,
        v * length * 0.43,
      );
    }
    blade.computeVertexNormals();
    m.add(
      blade,
      [0x92ac62, 0xdac67e, 0xbaca7a][i % 3],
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
        m.tube(0x76543b, px, 0.49, pz, 0.17, 2.18, 0.154);
        m.tube(0x987354, px, 1.58, pz, 0.15, 0.014);
        for (let t = 0; t < 4; t++) m.tube(0xd6ac71, px, 1.05 + t * 0.055, pz, 0.181, 0.046);
        if (j > 0) {
          m.line(0xbd915e, [px, 1.28, pz], [px + 1.115, 1.06, pz], 0.026);
          m.line(0xbd915e, [px + 1.115, 1.06, pz], [px + 2.23, 1.28, pz], 0.026);
        }
      }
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
  piers(m);
  shelter(m, house, 0xe4be87);
  shelter(m, manor, 0xf5f2d5);
  for (const [i, l] of locations.entries()) if (i > 0 && i < 6) stall(m, l.x - 1.15, l.z, i);
  for (const i of [-1, 1]) {
    m.box(cream, airfield.x + i * 1.5, 1.015, airfield.z, 0.62, 0.02, 6);
  }
  m.box(cream, airfield.x, 1.015, airfield.z, 3, 0.02, 0.65);
  scene.add(m.finish(paint));
  const districts: T.Group[] = [];
  for (let i = 0; i < blocks.length; i += 5) {
    const batch = new Model();
    for (let j = i; j < i + 5 && j < blocks.length; j++) building(batch, blocks[j], j * 3 + 2);
    const g = batch.finish(paint);
    g.userData.center = blocks[i + 2] ?? blocks[i];
    scene.add(g);
    districts.push(g);
  }
  for (let i = -10; i <= 10; i++) {
    if (!i) continue;
    palm(m, -14 + Math.sin(i * 3.6) * 1.2, i * 17.9, 6.9 + Math.sin(i * 4.5) * 1.6, i * 5);
    palm(m, -38 + Math.sin(i), i * 24 + 11, 6 + Math.sin(i), i);
  }
  for (const [i, a] of islands.entries()) {
    m.tube(0xf4d490, a.x, -0.24, a.z, a.r + 1, 2.48, a.r, 0, 0, 0, 44);
    for (let k = 0; k < 8; k++)
      palm(m, a.x + Math.cos(k) * a.r * 0.64, a.z + Math.sin(k) * a.r * 0.64, 5 + Math.sin(k * 3.5) * 1.3, k);
    if (i === 1) {
      m.box(cream, a.x, 4, a.z, 11, 6, 12, "plaster");
      m.box(wood, a.x, 7, a.z, 13, 0.5, 14);
      for (const side of [-4, 0, 4]) m.box(seaBlue, a.x - 5.55, 3, a.z + side, 0.15, 4, 2);
    } else {
      m.tube(cream, a.x, 8, a.z, 2.6, 14, 1.65);
      m.tube(0xab4226, a.x, 10, a.z, 2.11, 2, 1.99);
      m.tube(ink, a.x, 15, a.z, 2.44, 0.34);
      m.tube(0xffdc80, a.x, 16, a.z, 1.32, 1.85);
      m.tube(ink, a.x, 17.45, a.z, 1.88, 1.08, 0.18);
    }
  }
  scene.add(m.finish(paint));
  return districts;
}
