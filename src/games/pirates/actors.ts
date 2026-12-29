import * as T from "three";
import { Model, ink, steel, type Materials } from "./geometry";
import { outfits } from "./world";

type Ring = [number, number, number];
// Elliptical cross-sections for the shirt, trousers and sleeves. Joint pivots
// stay local to the moving deck, so limb animation never drives navigation.
function cloth(m: Model, c: number, rings: Ring[]) {
  const g = new T.BufferGeometry(),
    p: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const sides = 24,
    bottom = rings[0][0],
    top = rings[rings.length - 1][0];
  const height = top - bottom;
  // More closely spaced rings at the joints gather the fabric. Put the UV
  // seam on the inside/front so the visible back uses the full textile map.
  for (let row = 0; row <= 2 * (rings.length - 1); row++) {
    const [y0, rx0, rz0] = rings[Math.floor(row * 0.5)],
      [y1, rx1, rz1] = rings[Math.ceil(row * 0.5)];
    const y = (y0 + y1) * 0.5;
    const v = (y - bottom) / height;
    for (let i = 0; i <= sides; i++) {
      const u = i / sides,
        a = (u - 0.5) * Math.PI * 2;
      const folds =
        Math.sin(a * 5 + v * 1.8) * 0.022 +
        Math.sin(3 * a + v * 26) * 0.028 +
        Math.cos(a * 7 - v * 8) * 0.017;
      const size = 1 + folds + 0.027 * Math.sin(v * 31 + Math.cos(a * 2));
      p.push(
        0.5 * (rx0 + rx1) * Math.sin(a) * size,
        y + Math.cos(a * 2 + v * 5) * 0.0065 * Math.sin(Math.PI * v),
        0.5 * (rz0 + rz1) * Math.cos(a) * size,
      );
      uv.push(u * 2, v);
      if (row && i) {
        const b = row * (sides + 1) + i - 1;
        idx.push(b - sides - 1, b - sides, b, b - sides, b + 1, b);
      }
    }
  }
  g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  m.add(g, c, 0, 0, 0, 1, 1, 1, 0, 0, 0, "cotton");
  g.dispose();
}

function scarf(paint: Materials, color: number) {
  const m = new Model();
  for (let n = 0; n < 2; n++) {
    const g = new T.PlaneGeometry(1, 1, 7, 15),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = 0.5 - p.getY(i);
      p.setXYZ(
        i,
        u * (0.13 - 0.021 * n) - v * (0.075 + 0.096 * n) + Math.sin(v * 7 + n) * 0.016,
        -v * (0.445 - 0.12 * n) + 0.04 * u + 0.012 * Math.sin(15 * u) * v ** 4,
        v * 0.128 + 0.011 * Math.cos(u * 13 + v * 4) + 0.017 * Math.sin(9 * v + n) + n * 0.016,
      );
    }
    g.computeVertexNormals();
    m.add(g, color, 0, 0, 0, 1, 1, 1, 0, 0, 0, "woven");
    g.dispose();
  }
  const tails = m.finish(paint);
  tails.position.set(-0.088, 1.495, 0.147);
  return tails;
}

export function actor(paint: Materials, outfit: number, hero = false, variant = 0) {
  const m = new Model(),
    o = outfits[outfit],
    skin = [0x80472e, 0x693b28, 0x895739, 0x633720][variant % 4];
  const hair = 0x181311,
    leather = 0x4b3022,
    boot = 0x473629;
  const root = new T.Group(),
    torso = new T.Group();
  root.add(torso);
  m.ball(o.pants, 0, 0.908, 0, 0.366, 0.258, 0.28);
  cloth(m, o.shirt, [
    [0.944, 0.174, 0.123],
    [0.981, 0.205, 0.14],
    [1.016, 0.192, 0.135],
    [1.075, 0.212, 0.132],
    [1.11, 0.183, 0.123],
    [1.22, 0.179, 0.136],
    [1.34, 0.213, 0.148],
    [1.423, 0.236, 0.144],
    [1.477, 0.212, 0.124],
    [1.522, 0.102, 0.092],
  ]);
  m.tube(skin, 0, 1.54, 0, 0.085, 0.187, 0.075);
  m.ball(skin, 0, 1.675, -0.018, 0.235, 0.302, 0.251, 0, 0, 0, true);
  m.ball(skin, 0, 1.602, -0.05, 0.19, 0.164, 0.202);
  m.ball(skin, 0, 1.662, -0.144, 0.05, 0.085, 0.047);
  for (const side of [-1, 1]) {
    m.ball(skin, side * 0.117, 1.65, -0.003, 0.036, 0.068, 0.043);
    m.ball(hair, side * 0.05, 1.692, -0.135, 0.05, 0.011, 0.016);
    m.ball(hair, side * 0.049, 1.675, -0.136, 0.022, 0.012, 0.012);
  }
  m.ball(hair, 0, 1.75, -0.003, 0.239, 0.172, 0.263, 0, 0, 0, true);
  m.ball(hair, 0, 1.706, 0.041, 0.229, 0.172, 0.186);
  if (hero) {
    // Short curls above a tapered neckline.
    for (let i = 0; i < 116; i++) {
      const a = i * 2.39996,
        v = i / 116,
        r = 0.109 * Math.sqrt(1 - v * v);
      const diameter = 0.03 + 0.012 * Math.sin(a * 4) ** 2;
      m.ball(
        i % 4 ? 0x201712 : 0x32251b,
        r * Math.sin(a),
        1.729 + v * 0.113 + 0.004 * Math.cos(26 * a),
        r * 1.1 * Math.cos(a),
        diameter,
        0.036,
        diameter,
      );
    }
    m.ball(0x251a14, 0, 1.579, -0.067, 0.185, 0.103, 0.153);
    m.ball(0x9a5e43, 0, 1.616, -0.151, 0.064, 0.013, 0.014);
    for (const k of [-1, 1]) {
      m.ball(0x382320, k * 0.116, 1.653, 0.002, 0.017, 0.041, 0.027);
      m.ball(0x291c16, k * 0.078, 1.609, -0.081, 0.034, 0.089, 0.06, 0, 0, -k * 0.32);
      m.ball(0xcc9460, k * 0.112, 1.621, 0.001, 0.017, 0.019, 0.012);
      m.line(0x78a098, [k * 0.092, 1.47, 0.084], [k * 0.207, 1.45, 0.029], 0.004);
    }
    // Weathered webbing and a clasp crossing from shoulder to hip.
    m.box(0xf2ddbb, 0.009, 1.241, 0.146, 0.074, 0.64, 0.028, "leather", 0, 0, -0.59);
    for (const k of [-1, 1]) {
      const x = 0.009 + k * 0.023,
        y = 1.241 - k * 0.016;
      m.box(0xbf9060, x, y, 0.162, 0.003, 0.632, 0.004, "plain", 0, 0, -0.59);
    }
    m.box(steel, 0.09, 1.37, 0.173, 0.084, 0.063, 0.014, "plain", 0, 0, -0.59);
    m.box(0x865e3c, 0.09, 1.37, 0.184, 0.057, 0.036, 0.016, "plain", 0, 0, -0.59);
    m.cushion(0xfff0ce, -0.153, 1.017, 0.142, 0.215, 0.212, 0.093, 0.021, -0.1, "leather");
    m.cushion(0xffefdd, -0.153, 1.061, 0.193, 0.202, 0.102, 0.022, 0.01, 0, "leather");
    m.box(0x503422, -0.153, 1.025, 0.208, 0.037, 0.114, 0.014);
    m.ball(0xe4b367, -0.153, 1.009, 0.218, 0.025, 0.024, 0.013);
    m.cushion(0x2c3937, 0.196, 0.977, 0.048, 0.106, 0.158, 0.116, 0.019);
    m.tube(ink, 0.206, 1.118, 0.088, 0.009, 0.159);
    for (const k of [-1, 1]) {
      m.box(0x73563b, k * 0.086, 0.913, 0.129, 0.121, 0.087, 0.022, "plain", 0, k * 0.31, 0.02);
      m.box(o.pants, k * 0.086, 0.924, 0.144, 0.131, 0.04, 0.016, "cotton", 0, k * 0.31, 0.02);
      m.ball(0xc39757, k * 0.088, 0.925, 0.154, 0.013, 0.012, 0.009);
    }
  }
  m.ball(leather, 0, 0.97, 0, 0.397, 0.076, 0.311);
  m.ball(o.cloth, 0, 1.511, 0, 0.358, 0.139, 0.317, 0, 0, -0.025, true, "woven");
  m.ball(o.cloth, -0.024, 1.483, 0.062, 0.348, 0.105, 0.245, 0.1, 0.04, 0.25, true, "woven");
  if (hero) {
    m.ball(o.cloth, -0.079, 1.492, 0.131, 0.134, 0.116, 0.098, 0.27, 0.25, 0.51, false, "woven");
    for (const k of [-1, 1]) {
      m.line(0x463326, [k * 0.167, 1.466, 0.086], [k * 0.204, 1.435, -0.049], 0.021);
      m.line(0xd8b387, [k * 0.174, 1.472, 0.083], [k * 0.208, 1.448, -0.049], 0.006);
    }
  }
  const tails = hero ? scarf(paint, o.cloth) : null;
  if (tails) torso.add(tails);
  m.finish(paint, torso);
  const legs: T.Group[] = [],
    arms: T.Group[] = [],
    elbows: T.Group[] = [],
    knees: T.Group[] = [];
  for (const k of [-1, 1]) {
    cloth(m, o.pants, [
      [-0.44, 0.091, 0.094],
      [-0.398, 0.086, 0.1],
      [-0.37, 0.097, 0.116],
      [-0.285, 0.099, 0.102],
      [-0.157, 0.112, 0.12],
      [0, 0.104, 0.126],
      [0.05, 0.08, 0.097],
    ]);
    m.cushion(o.pants, k * 0.088, -0.216, 0.008, 0.062, 0.162, 0.145, 0.016, -0.1, "cotton");
    m.cushion(o.pants, k * 0.094, -0.165, 0.007, 0.071, 0.065, 0.161, 0.013, 0, "cotton");
    if (hero) {
      m.ball(0x89613d, k * 0.131, -0.179, 0.021, 0.012, 0.014, 0.019);
      m.line(0x745f46, [k * 0.083, -0.114, 0.072], [k * 0.071, -0.389, 0.059], 0.0038);
    }
    const leg = m.finish(paint);
    leg.position.set(k * 0.099, 0.904, 0);
    leg.rotation.z = k * 0.08;
    root.add(leg);
    legs.push(leg);
    cloth(m, o.pants, [
      [-0.303, 0.072, 0.079],
      [-0.27, 0.089, 0.093],
      [-0.244, 0.076, 0.081],
      [-0.206, 0.093, 0.092],
      [-0.112, 0.084, 0.097],
      [0, 0.093, 0.104],
      [0.036, 0.089, 0.099],
    ]);
    m.tube(boot, 0, -0.339, 0, 0.076, 0.17, 0.079);
    m.ball(boot, 0, -0.409, -0.045, 0.158, 0.133, 0.283);
    m.cushion(ink, 0, -0.458, -0.042, 0.154, 0.046, 0.267, 0.022);
    if (hero) {
      m.cushion(0x584337, 0, -0.412, 0.032, 0.144, 0.069, 0.087, 0.023);
      m.tube(0x584337, 0, -0.283, 0, 0.081, 0.021, 0.084);
    }
    if (hero) for (const j of [0, 1, 2]) m.box(0x896849, 0, -0.302 - 0.024 * j, -0.069, 0.106, 0.011, 0.012);
    const knee = m.finish(paint);
    knee.position.y = -0.42;
    leg.add(knee);
    knees.push(knee);
    m.ball(o.shirt, 0, 0, 0, 0.178, 0.175, 0.182, 0, 0, 0, false, "cotton");
    cloth(m, o.shirt, [
      [-0.306, 0.068, 0.075],
      [-0.299, 0.081, 0.086],
      [-0.252, 0.083, 0.083],
      [-0.231, 0.073, 0.08],
      [-0.126, 0.089, 0.092],
      [0, 0.089, 0.09],
    ]);
    m.tube(o.shirt, 0, -0.277, 0, 0.086, 0.036, 0.083, 0, 0, 0, 16, "cotton");
    const arm = m.finish(paint);
    arm.position.set(k * 0.214, 1.408, 0);
    torso.add(arm);
    arms.push(arm);
    m.ball(skin, 0, -0.293, 0, 0.124, 0.13, 0.129);
    m.tube(skin, 0, -0.395, -0.023, 0.044, 0.249, 0.066, 0.17);
    m.ball(skin, 0, -0.503, -0.05, 0.082, 0.088, 0.092);
    m.ball(skin, 0, -0.568, -0.062, 0.082, 0.159, 0.101, 0.19);
    m.tube(k === 1 ? ink : leather, 0, -0.475, -0.037, 0.05, 0.051, 0.05, 0.17);
    if (hero) {
      m.ball(skin, -k * 0.042, -0.55, -0.096, 0.044, 0.074, 0.052, 0.35);
      for (let j = 0; j < 4; j++)
        m.ball(skin, k * 0.012, -0.621, -0.094 + j * 0.022, 0.052, 0.069, 0.024, 0.086);
      if (k < 0) m.tube(steel, -0.042, -0.471, -0.047, 0.033, 0.022, 0.033, 0, 0, Math.PI / 2);
    }
    const elbow = new T.Group(),
      lower = m.finish(paint);
    lower.position.y = 0.292;
    elbow.position.y = -0.292;
    elbow.add(lower);
    arm.add(elbow);
    elbows.push(elbow);
  }
  m.box(ink, 0, -0.61, -0.29, 0.064, 0.11, 0.62);
  m.box(0x393f41, 0, -0.551, -0.18, 0.081, 0.088, 0.24);
  m.box(ink, 0, -0.714, -0.3, 0.067, 0.21, 0.106, "plain", -0.21);
  const gun = m.finish(paint);
  gun.rotation.x = -1.5;
  gun.position.set(0, -0.58, -0.62);
  gun.position.y += 0.292;
  elbows[1].add(gun);
  const animate = (
    phase: number,
    move: number,
    aim: boolean,
    helm: boolean,
    swim: boolean,
    climb: boolean,
    elevation = 0,
    time = 0,
  ) => {
    gun.visible = aim;
    const swing = Math.sin(phase) * move;
    const stride = Math.min(1, move),
      breath = Math.sin(time * 2.7);
    if (tails) {
      tails.rotation.x = -0.067 - 0.052 * Math.sin(4.3 * time) - 0.21 * stride - (helm ? 0.18 : 0);
      tails.rotation.z = 0.059 * Math.sin(3.5 * time) + 0.074 * swing;
    }
    root.rotation.x = swim ? -1.14 : 0;
    torso.rotation.y = (aim ? 0.025 : 0.12) * swing;
    torso.position.y = 0.023 * Math.abs(swing) + 0.004 * breath;
    torso.rotation.z = 0.034 * Math.cos(phase) * stride;
    torso.rotation.x = helm ? -0.04 : -0.036 * stride;
    torso.position.x = -torso.rotation.z;
    torso.position.z = -torso.rotation.x;
    for (let j = 0; j < 2; j++) {
      const sign = j === 0 ? -1 : 1;
      legs[j].rotation.x = sign * swing * 0.56 + (climb ? 0.54 : 0.06);
      knees[j].rotation.x = -0.06 - Math.max(0, Math.cos(phase) * sign) * move * 0.63 - (climb ? 0.48 : 0);
      const bend = swim
        ? 0.38
        : climb
          ? 0.48
          : aim
            ? 0.11
            : helm
              ? 0.51
              : 0.17 + 0.19 * stride + 0.11 * sign * swing + 0.025 * breath;
      elbows[j].rotation.x = bend;
      arms[j].rotation.x = swim
        ? phase + Math.PI * j
        : climb
          ? 2.39 + sign * 0.5 * swing
          : aim
            ? 1.51 + elevation - bend
            : helm
              ? 0.65
              : -sign * swing * 0.53 - 0.088 - 0.017 * breath;
      arms[j].rotation.z = sign * (aim ? -0.21 : helm ? -0.16 : 0.137);
      arms[j].rotation.y = aim ? sign * 0.23 : 0;
    }
  };
  animate(0, 0, false, false, false, false);
  return { root, animate };
}
