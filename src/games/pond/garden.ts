import * as T from "three";
import { seededRandom } from "../../engine/math";
import type { sculpt } from "./models";

type Put = ReturnType<typeof sculpt>["put"];
const tau = Math.PI * 2;
export function foldedLeaf() {
  // Raised midrib and tapered tip, with a closed underside for views from below.
  const g = new T.BufferGeometry();
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [0, 0, -0.52, -0.49, 0.02, -0.04, 0, 0.17, 0.05, 0.49, 0.02, -0.04, 0, -0.2, 0.48, 0, -0.07, 0.02],
      3,
    ),
  );
  g.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3, 0, 5, 1, 0, 3, 5, 1, 5, 4, 3, 4, 5]);
  g.computeVertexNormals();
  return g;
}
export function basket(p: Put, x: number, z: number, s: number, fruit: string, base = 0.12) {
  p("post", "#ae763a", x, base + 0.32 * s, z, 0.79 * s, 0.6 * s, 0.79 * s);
  for (let row = 0; row < 6; row++)
    p(
      "ring",
      row % 2 ? "#d7a653" : "#e7bb69",
      x,
      base + (0.09 + row * 0.101) * s,
      z,
      0.82 * s,
      0.42 * s,
      0.82 * s,
    );
  for (let i = 0; i < 13; i++) {
    const a = (i * tau) / 13;
    p(
      "box",
      "#b5854b",
      x + Math.sin(a) * s * 0.386,
      base + 0.34 * s,
      z + Math.cos(a) * s * 0.386,
      0.045 * s,
      0.51 * s,
      0.043 * s,
      0,
      a,
    );
  }
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4,
      r = Math.sqrt(i / 12) * 0.31 * s;
    p(
      "ball",
      fruit,
      x + Math.cos(a) * r,
      base + (0.66 + 0.06 * Math.sin(i)) * s,
      z + Math.sin(a) * r,
      0.23 * s,
      0.22 * s,
      0.23 * s,
    );
  }
}
export function lotus(p: Put, x: number, z: number, s: number, angle: number) {
  for (let j = 0; j < 4; j++) {
    const a = angle + j * 2.4;
    const dx = x + Math.sin(a) * s * 0.31,
      dz = z + Math.cos(a) * s * 0.31;
    p(
      "pad",
      ["#79ac45", "#97bd51", "#669d42", "#b3bd50"][j],
      dx,
      0.178 + j * 0.004,
      dz,
      s * 0.55,
      0.035,
      s * 0.48,
      0,
      a,
    );
    for (let k = 0; k < 4; k++) {
      const b = a + k * 1.4;
      p(
        "box",
        "#b2c971",
        dx + Math.sin(b) * s * 0.105,
        0.201 + j * 0.004,
        dz + Math.cos(b) * s * 0.105,
        0.012,
        0.009,
        s * 0.19,
        0,
        b,
      );
    }
  }
  for (let row = 0; row < 2; row++)
    for (let j = 0; j < 7; j++) {
      const a = angle + (j * tau) / 7 + row * 0.4,
        r = (0.14 - row * 0.065) * s;
      p(
        "leaf",
        row ? "#ffb6bf" : "#ee7398",
        x + Math.sin(a) * r,
        0.25 + row * 0.075 * s,
        z + Math.cos(a) * r,
        0.16 * s,
        0.34 * s,
        0.33 * s,
        -0.35 - row * 0.48,
        a,
      );
    }
  p("ball", "#ffce53", x, 0.37, z, 0.14 * s, 0.1 * s, 0.14 * s);
}
export function orchard(p: Put, x: number, z: number, s: number, fruit: boolean) {
  const rand = seededRandom(Math.round((x + 15) * 1463 + (z + 13) * 815));
  p("post", "#805028", x, 0.87 * s, z, 0.42 * s, 1.74 * s, 0.4 * s, 0, x, 0.06);
  for (let i = 0; i < 5; i++) {
    const a = (i * tau) / 5 + 0.28;
    p(
      "stone",
      "#82572f",
      x + Math.sin(a) * 0.19 * s,
      0.15 * s,
      z + Math.cos(a) * 0.19 * s,
      0.23 * s,
      0.32 * s,
      0.69 * s,
      0,
      a,
    );
  }
  const palette = ["#318445", "#519438", "#74a637", "#95b73a", "#4e9b41", "#a4bc3f"];
  for (let branch = 0; branch < 6; branch++) {
    const a = branch * 2.4 + rand() * 0.5,
      r = branch === 5 ? 0.15 : 0.48 + rand() * 0.28;
    const cx = x + Math.sin(a) * r * s,
      cz = z + Math.cos(a) * r * s,
      cy = (branch === 5 ? 2.78 : 1.84 + rand() * 0.48) * s;
    p(
      "post",
      "#89572f",
      (x + cx) / 2,
      cy * 0.72,
      (z + cz) / 2,
      0.17 * s,
      0.96 * s,
      0.18 * s,
      0.55 * Math.cos(a),
      0,
      -0.55 * Math.sin(a),
    );
    p("stone", palette[branch], cx, cy, cz, 1.18 * s, 0.9 * s, 1.14 * s, 0, a);
    for (let j = 0; j < 19; j++) {
      const b = j * 2.4 + a,
        ring = 0.35 + rand() * 0.27;
      const lx = cx + Math.sin(b) * ring * s,
        lz = cz + Math.cos(b) * ring * s;
      const ly = cy + (0.4 - ring * 0.39 + rand() * 0.28) * s;
      p(
        "leaf",
        palette[(branch + j) % palette.length],
        lx,
        ly,
        lz,
        (0.37 + rand() * 0.16) * s,
        0.45 * s,
        0.62 * s,
        0.1 + rand() * 0.33,
        b,
      );
      if (fruit && j % 5 === 0) {
        p("post", "#9c7941", lx, ly - 0.27 * s, lz, 0.025 * s, 0.29 * s, 0.025 * s);
        for (let k = 0; k < 4; k++)
          p(
            "ball",
            k % 2 ? "#9d294c" : "#60284d",
            lx + Math.sin(k * 2) * 0.044 * s,
            ly - (0.42 + k * 0.05) * s,
            lz + Math.cos(k * 2) * 0.044 * s,
            0.14 * s,
            0.16 * s,
            0.14 * s,
          );
      }
    }
  }
}
export function gardenDetails(p: Put, jetty: Put) {
  const rand = seededRandom(9181);
  for (const [x, z, s, c] of [
    [-3.55, -4, 0.86, "#ab3751"],
    [-3, -3.95, 0.6, "#fabd42"],
    [4.0, 4.05, 0.87, "#d84e4d"],
    [5.03, 4.16, 0.67, "#a22d50"],
    [-0.6, 4.58, 0.82, "#c4d97b"],
    [-0.92, 5.9, 1.0, "#9c2446"],
    [-0.04, 5.79, 0.88, "#e5b436"],
    [0.62, 5.69, 0.58, "#e1dc9a"],
  ] as const)
    basket(p, x, z, s, c);
  // A broad jetty faces the player, with mooring ropes and a fishing station.
  for (let i = 0; i < 10; i++)
    jetty("box", i % 3 ? "#bf874d" : "#d4a259", -2, 0.36, 4.26 - i * 0.255, 1.62, 0.13, 0.24, 0, 0.045);
  for (const xx of [-2.72, -1.28])
    for (const zz of [2.04, 4.24]) {
      jetty("post", "#82552d", xx, 0.29, zz, 0.18, 0.92, 0.18);
      for (let j = 0; j < 3; j++) jetty("ring", "#d0b278", xx, 0.52 + j * 0.04, zz, 0.24, 0.18, 0.24);
    }
  for (let i = 0; i < 4; i++)
    p("box", "#b4a37f", -0.65 + i * 0.37, 0.15, 4.38, 0.42, 0.08, 0.57, 0, -0.23 + i * 0.15);
  for (let i = 0; i < 76; i++) {
    const a = rand() * tau,
      x = 7.52 * Math.cos(a),
      z = 4.3 * Math.sin(a);
    if ((z > 2.9 && x < 6 && x > -6.5) || (z < -2.4 && Math.abs(Math.abs(x) - 5) < 1.9)) continue;
    for (let j = 0; j < 4; j++) {
      const dx = x + rand() * 0.5 - 0.25,
        dz = z + rand() * 0.45 - 0.22;
      p("leaf", j % 2 ? "#629a39" : "#99bb46", dx, 0.24, dz, 0.14, 0.35, 0.48, -0.8, rand() * tau);
      if (i % 4 === 0) p("ball", j % 2 ? "#bd7dbf" : "#f1b5cb", dx, 0.34, dz, 0.15, 0.17, 0.16);
    }
  }
  // Mophead blossoms and bean vines frame the garden side of the pond.
  for (const [x, z] of [
    [-7.16, 3.43],
    [-6.92, 3.07],
    [-6.65, 2.86],
    [-7.18, 3.9],
    [6.7, 2.88],
    [6.95, 2.5],
    [-2.86, -4.0],
    [-2.49, -4.07],
  ]) {
    for (let j = 0; j < 7; j++) {
      const a = j * 2.4,
        dx = x + Math.sin(a) * 0.24,
        dz = z + Math.cos(a) * 0.24;
      p("leaf", "#448442", dx, 0.31, dz, 0.35, 0.44, 0.57, -0.45, a);
      for (let k = 0; k < 4; k++)
        p(
          "ball",
          ["#af87c5", "#cba1d9", "#927bb8", "#dac2e0"][k],
          dx + Math.sin(k * 2) * 0.075,
          0.48 + (j % 3) * 0.05,
          dz + Math.cos(k * 2) * 0.075,
          0.19,
          0.16,
          0.19,
        );
    }
  }
  for (let i = 0; i < 5; i++) {
    const x = -6.72 + i * 0.6;
    p("post", "#ac8b45", x, 0.91, 4.64, 0.07, 1.64, 0.07, 0, 0, 0.035);
    for (let j = 0; j < 5; j++)
      p(
        "leaf",
        j % 2 ? "#77ad43" : "#469344",
        x + Math.sin(j * 2) * 0.14,
        0.42 + j * 0.23,
        4.7,
        0.29,
        0.37,
        0.37,
        0.75,
        j * 2,
      );
  }
  for (const y of [0.8, 1.4]) p("box", "#bb9755", -5.51, y, 4.63, 2.64, 0.06, 0.065);
  for (const [x, z, s] of [
    [-5.5, 1.25, 0.97],
    [-4.2, 2.1, 0.83],
    [4.9, -1.64, 0.95],
    [4.6, 1.83, 0.92],
    [1.25, -2.54, 0.76],
    [-1.45, -2.35, 0.65],
  ])
    lotus(p, x, z, s, rand() * tau);
}
export function festivalDecor(p: Put, stage: number) {
  if (stage === 1) {
    for (const x of [-4, -0.6, 2.8]) p("post", "#94582d", x, 1.35, 6.12, 0.15, 2.7, 0.15);
    for (let i = 0; i < 24; i++) {
      const x = -4 + i * 0.287,
        y = 2.68 - 0.31 * Math.sin(((i % 12) * Math.PI) / 12);
      p("box", "#89663c", x + 0.13, y, 6.12, 0.3, 0.037, 0.034, 0, 0, -0.087 * Math.cos((i * Math.PI) / 12));
      if (i % 3 === 1) {
        p("ball", i % 2 ? "#f26d34" : "#edb444", x, y - 0.23, 6.12, 0.35, 0.41, 0.34);
        p("post", "#f3c668", x, y - 0.49, 6.12, 0.065, 0.17, 0.065);
      }
    }
  } else if (stage === 2) {
    p("ball", "#784429", 5.12, 0.22, 0.2, 0.93, 0.42, 1.95);
    p("ball", "#d5a15b", 5.12, 0.39, 0.2, 0.79, 0.14, 1.72);
    for (const x of [4.81, 5.43])
      for (const z of [-0.27, 0.67]) p("post", "#855331", x, 0.77, z, 0.07, 0.84, 0.07);
    for (let i = 0; i < 7; i++)
      p("box", i % 2 ? "#e9c47b" : "#388c84", 5.12, 1.22, 0.2 + (i - 3) * 0.18, 1.02, 0.12, 0.185);
    basket(p, 5.12, -0.34, 0.35, "#e9b34b", 0.37);
  } else {
    p("post", "#bd9268", 7.17, 0.13, 4.83, 2.65, 0.23, 2.42);
    p("post", "#debd83", 7.17, 0.25, 4.83, 2.46, 0.14, 2.24);
    for (const side of [-1, 1]) {
      const x = 7.17 + side * 1.05;
      p("box", "#c85c37", x, 0.85, 4.83, 0.095, 0.11, 1.64);
      for (let j = -2; j <= 2; j++) p("post", "#d9ab64", x, 0.57, 4.83 + j * 0.29, 0.055, 0.51, 0.055);
      p("ball", "#ec6942", x, 1.57, 5.6, 0.24, 0.33, 0.24);
    }
    for (const x of [-1.05, 1.05])
      for (const z of [-0.77, 0.77]) p("post", "#b6452d", x + 7.17, 0.98, z + 4.83, 0.13, 1.85, 0.13);
    for (let row = 0; row < 3; row++)
      p(
        "cone",
        ["#176a65", "#23918b", "#247a77"][row],
        7.17,
        2.03 + row * 0.22,
        4.83,
        3.35 - row * 0.64,
        0.88,
        3.35 - row * 0.64,
        0,
        Math.PI / 4,
      );
    // Follow the seven hips of the glazed roof with stepped ridge tiles.
    for (let i = 0; i < 7; i++) {
      const a = Math.PI / 4 + (i * tau) / 7;
      for (let j = 0; j < 9; j++) {
        const r = 0.12 + j * 0.19;
        p(
          "ball",
          j === 8 ? "#ebbd61" : "#60a99b",
          7.17 + Math.sin(a) * r,
          2.9 - 0.83 * r + 0.078 * Math.max(0, j - 6),
          4.83 + Math.cos(a) * r,
          0.12,
          0.12,
          0.12,
        );
      }
    }
    p("ball", "#ffc45c", 7.17, 2.89, 4.83, 0.23, 0.31, 0.23);
  }
}
