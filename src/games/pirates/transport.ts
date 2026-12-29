import * as T from "three";
import { Model, cream, ink, steel, seaBlue, type Materials } from "./geometry";
import { ships } from "./world";

const red = 0x963923;
// Deck height is the origin on each boat. Hull bands share a tapered bow.
function band(m: Model, c: number, w: number, d: number, y: number, h: number, k = 1) {
  const a = w / 2,
    b = d / 2;
  const shape = new T.Shape();
  shape.moveTo(-a * k, -b);
  shape.lineTo(-a, b * 0.23);
  shape.quadraticCurveTo(-a, b * 0.83, 0, b * 1.03);
  shape.quadraticCurveTo(a, b * 0.83, a, b * 0.23);
  shape.lineTo(a * k, -b);
  shape.closePath();
  const edge = Math.min(0.06, h * 0.24);
  const g = new T.ExtrudeGeometry(shape, {
    depth: h - edge * 2,
    curveSegments: 7,
    bevelThickness: edge,
    bevelSize: edge,
    bevelSegments: 2,
  });
  m.add(g, c, 0, y + edge, 0, 1, 1, 1, -Math.PI / 2);
  g.dispose();
}
export function speedboat(paint: Materials, escort = false) {
  const m = new Model(),
    navy = escort ? 0x184f4c : seaBlue;
  band(m, 0x212d33, 3.22, 7.66, -1.48, 0.54, 0.86);
  band(m, cream, 3.48, 7.7, -1.03, 0.095, 0.94);
  band(m, navy, 3.65, 7.84, -0.95, 0.87, 0.94);
  band(m, steel, 3.71, 7.93, -0.16, 0.08, 0.94);
  band(m, 0xf7e9ca, 3.61, 7.82, -0.085, 0.09, 0.94);
  m.box(0xf0d0a0, 0, 0.015, 1, 2.81, 0.036, 5.48, "timber");
  for (const sign of [-1, 1]) {
    const x = sign * 1.72;
    m.box(navy, x, 0.189, 1.01, 0.2, 0.43, 5.62);
    m.box(cream, x, 0.415, 1.01, 0.215, 0.074, 5.63);
    m.line(cream, [x, 0.38, -1.74], [0, 0.38, -3.93], 0.097);
    m.line(steel, [x, 0.51, -1.24], [0, 0.51, -3.87], 0.036);
    m.line(ink, [x, 0.29, 2.66], [x * 0.85, 1.93, 1.53], 0.063);
    m.line(ink, [x, 0.29, 1.13], [x * 0.85, 1.93, 1.53], 0.055);
    m.line(steel, [x, 1.94, 1.53], [0, 1.94, 1.53], 0.055);
    m.tube(sign < 0 ? 0xd53d22 : 0x64ae83, x * 0.79, 2, 1.55, 0.071, 0.108);
    const motor = sign * 0.74;
    m.box(ink, motor, -0.51, 4.1, 0.51, 1.25, 0.53);
    m.ball(ink, motor, 0.02, 4.17, 0.92, 1.02, 1.2);
    m.cushion(0x273543, motor, 0.014, 4.2, 0.86, 0.9, 1.19, 0.21);
    m.cushion(0x364856, motor, 0.389, 4.17, 0.72, 0.148, 0.96, 0.07);
    m.box(0xd0b881, motor, 0.15, 4.797, 0.6, 0.056, 0.025);
    m.box(ink, motor, 0.09, 4.801, 0.52, 0.05, 0.025);
    for (let j = 0; j < 4; j++) m.box(ink, motor, -0.05 - j * 0.04, 4.794, 0.55, 0.018, 0.025);
    m.box(0x7a8792, motor, 0.23, 4.798, 0.32, 0.025, 0.02);
    for (const z of [0.16, 2.52]) {
      m.tube(steel, motor, 0.25, z, 0.085, 0.49);
      m.cushion(cream, motor, 0.49, z, 0.76, 0.17, 0.66, 0.075);
      m.ball(0xe8c496, motor, 0.58, z, 0.74, 0.16, 0.68);
      m.cushion(cream, motor, 0.79, z + 0.29, 0.77, 0.61, 0.17, 0.08, 0.14);
      m.cushion(0xb18f6d, motor, 0.76, z + 0.397, 0.6, 0.36, 0.043, 0.021, 0.14);
      for (let k = -2; k <= 2; k++)
        m.box(0xd0b291, motor + k * 0.09, 0.765, z + 0.421, 0.012, 0.28, 0.009, "plain", 0.14);
      m.cushion(cream, motor, 1.096, z + 0.337, 0.63, 0.172, 0.227, 0.077);
    }
    for (const z of [1.01, 1.72]) m.tube(steel, x * 1.09, -0.18, z, 0.037, 1.47);
    for (let j = 0; j < 5; j++)
      m.line(steel, [x * 1.09, -0.84 + j * 0.26, 1.01], [x * 1.09, -0.84 + j * 0.26, 1.72], 0.031);
  }
  m.box(navy, 0, 0.43, 3.82, 3.23, 0.81, 0.19);
  m.cushion(cream, 0, 0.87, 3.82, 3.33, 0.11, 0.25, 0.05);
  for (const k of [-1, 1]) {
    m.cushion(navy, k * 1.67, 0.21, 1.05, 0.18, 0.38, 5.12, 0.08);
    m.line(steel, [k * 1.63, 0.45, -1], [k * 1.63, 0.54, 3.54], 0.022);
    m.tube(steel, k * 1.3, 1.973, 1.53, 0.057, 0.14);
  }
  m.box(navy, 0, 0.46, -1.09, 2.86, 0.9, 0.53);
  m.box(ink, 0, 0.95, -1.01, 2.89, 0.15, 0.56);
  m.box(0x5592a1, 0, 1.29, -1.14, 2.91, 0.65, 0.035, "glass", 0.51);
  for (const x of [-1.45, 0, 1.45]) m.line(ink, [x, 0.98, -1.3], [x, 1.58, -0.97], 0.035);
  m.box(ink, 0, 1.58, -0.97, 2.96, 0.057, 0.057);
  for (let i = 0; i < 4; i++) m.tube(cream, -1.03 + 0.22 * i, 1.05, -0.717, 0.082, 0.092, 0.082, Math.PI / 2);
  const wheel = new T.TorusGeometry(0.226, 0.031, 6, 20);
  m.add(wheel, ink, -0.65, 0.96, -0.56, 1, 1, 1, -0.4);
  wheel.dispose();
  for (let j = 0; j < 3; j++)
    m.line(
      steel,
      [-0.65, 0.96, -0.56],
      [-0.65 + Math.cos(j * 2.094) * 0.22, 0.96 + Math.sin(j * 2.094) * 0.22, -0.57],
      0.02,
    );
  return m.finish(paint);
}

export function freighter(paint: Materials, i: number) {
  const m = new Model(),
    { w, d, h, type } = ships[i],
    yacht = type === "yacht",
    boss = type === "boss";
  band(m, red, w * 0.917, d * 0.97, -h - 0.76, 0.93);
  band(m, yacht ? cream : boss ? 0x262e36 : 0x22405a, w * 0.986, d, -h + 0.1, h - 0.12);
  band(m, 0xf3d8b4, w * 0.987, d, -0.08, 0.1);
  m.box(0xc69964, 0, 0.014, d * 0.02, w * 0.87, 0.03, d * 0.72, "timber");
  for (const side of [-1, 1]) {
    for (let k = -2; k < 5; k++) {
      m.tube(ink, side * w * 0.496, -0.57, k * d * 0.086, 0.188, 0.11, 0.188, 0, 0, Math.PI / 2);
      m.tube(steel, side * w * 0.493, -0.57, k * d * 0.086, 0.235, 0.093, 0.235, 0, 0, Math.PI / 2);
    }
  }
  m.box(0xf5e8cf, 0, 1.48, d * 0.28, w * 0.72, 2.95, d * 0.23, "metal");
  m.box(cream, 0, 3.85, d * 0.315, w * 0.8, 1.92, d * 0.178);
  m.box(ink, 0, 4.04, d * 0.315, w * 0.812, 0.78, d * 0.187);
  m.box(0xcfc2ab, 0, 4.97, d * 0.315, w * 0.87, 0.26, d * 0.22);
  for (let j = -3; j <= 3; j++) m.box(cream, j * w * 0.11, 4.02, d * 0.315, 0.105, 0.95, d * 0.19);
  m.tube(ink, 0, 6, d * 0.35, 0.095, 3.2);
  m.line(ink, [-1.9, 6.66, d * 0.35], [1.9, 6.66, d * 0.35], 0.069);
  m.box(boss ? 0xb92a16 : 0x2398a8, 0.7, 7.13, d * 0.35, 1.4, 0.83, 0.07);
  for (const sign of [-1, 1]) {
    const x = sign * w * 0.489;
    for (let j = -3; j <= 4; j++) m.tube(cream, x, 0.39, d * j * 0.106, 0.037, 0.78);
    m.line(cream, [x, 0.74, -d * 0.315], [x, 0.74, d * 0.425], 0.048);
    m.line(cream, [x, 0.74, -d * 0.315], [0, 0.74, -d * 0.495], 0.045);
    for (const z of [-0.4, 0.4]) m.tube(steel, x * 1.035, -0.68, z, 0.038, 2.95);
    for (let j = 0; j < 10; j++)
      m.line(steel, [x * 1.035, 0.55 - j * 0.27, -0.4], [x * 1.035, 0.55 - j * 0.27, 0.4], 0.033);
    if (!yacht) {
      m.box(
        sign === 1 ? red : 0x37655b,
        sign * w * 0.23,
        1.03,
        -d * 0.21,
        w * 0.255,
        2.06,
        d * 0.24,
        "metal",
      );
      for (let j = 0; j < 13; j++)
        m.box(0x694b38, sign * w * 0.23, 1.07, -d * 0.33 + j * d * 0.02, w * 0.26, 2.09, 0.055);
    }
  }
  if (!yacht) {
    m.tube(0xcd8c48, 0, 3, -d * 0.33, 0.22, 6);
    m.line(0xe1ad5a, [0, 4.7, -d * 0.33], [0, 7, -1], 0.15);
    m.line(ink, [0, 6.1, -d * 0.33], [0, 7, -1], 0.028);
    m.line(ink, [0, 7, -1], [0, 2.8, -1], 0.025);
    m.tube(ink, 1.7, 5.7, d * 0.365, 0.72, 1.51);
  }
  return m.finish(paint);
}
export function sedan(paint: Materials, i: number) {
  const m = new Model(),
    c = [0xece6d1, 0x2d546b, 0x913831, 0xa7875c][i % 4];
  m.cushion(c, 0, 0.61, 0, 1.93, 0.69, 4.2, 0.165);
  m.box(c, 0, 1.02, -1.35, 1.86, 0.16, 1.56, "plain", -0.12);
  m.box(0x263e47, 0, 1.25, 0.31, 1.79, 0.71, 2.05);
  m.cushion(c, 0, 1.62, 0.31, 1.9, 0.136, 2.05, 0.061);
  m.box(cream, 0, 0.64, 2.128, 0.57, 0.18, 0.025);
  m.box(ink, 0, 0.75, -2.107, 0.94, 0.27, 0.069);
  for (let i = 0; i < 3; i++) m.box(steel, 0, 0.66 + i * 0.09, -2.144, 0.89, 0.021, 0.024);
  for (const sign of [-1, 1]) {
    m.box(0x2c4a57, 0, 1.24, 0.29 + sign * 1.23, 1.76, 0.86, 0.06, "plain", -0.61 * sign);
    m.box(ink, 0, 0.43, 2.08 * sign, 2, 0.175, 0.2);
    for (const k of [-1, 1]) {
      m.box(k > 0 ? 0xd93623 : 0xffe5b9, sign * 0.68, 0.78, k * 2.1, 0.46, 0.22, 0.06);
      m.tube(ink, sign * 0.95, 0.41, k * 1.4, 0.407, 0.24, 0.407, 0, 0, Math.PI / 2, 16);
      m.tube(steel, sign * 1.085, 0.41, k * 1.4, 0.238, 0.045, 0.238, 0, 0, Math.PI / 2);
      m.box(c, sign * 0.895, 1.23, 0.32 + k, 0.08, 0.83, 0.1);
    }
    m.box(c, sign * 0.91, 1.28, 0.32, 0.08, 0.78, 0.1);
    m.box(c, sign * 1.003, 1.15, -0.7, 0.22, 0.12, 0.24);
  }
  return m.finish(paint);
}
export function helicopter(paint: Materials) {
  const m = new Model();
  m.ball(0x40574e, 0, 1.59, 0, 2.87, 2.71, 5.67);
  m.ball(0x243647, 0, 1.78, -1.07, 2.81, 2.16, 3.86);
  m.line(ink, [0, 1.68, 1.2], [0, 2.48, 7.17], 0.34);
  m.box(0x40574e, 0, 3, 7, 0.24, 2.9, 1.1, "plain", 0.35);
  m.tube(steel, 0, 3.11, 0, 0.13, 1.4);
  for (const k of [-1, 1]) {
    m.line(ink, [k * 1.29, 0.12, -2.45], [k * 1.29, 0.12, 2.45], 0.1);
    for (const j of [-1, 1]) m.line(steel, [k * 1.29, 0.12, j * 1.24], [k * 0.62, 1, j * 1.24], 0.096);
  }
  const root = m.finish(paint);
  m.box(ink, 0, 3.82, 0, 13, 0.058, 0.34);
  m.box(ink, 0, 3.82, 0, 0.34, 0.058, 13);
  const rotor = m.finish(paint);
  root.add(rotor);
  return { root, rotor };
}
