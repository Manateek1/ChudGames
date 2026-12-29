import * as T from "three";
import { Model, ink, steel, type Materials } from "./geometry";
import { outfits } from "./world";

type Ring = [number, number, number, number?];
// Elliptical cross-sections for the shirt, trousers and sleeves. Joint pivots
// stay local to the moving deck, so limb animation never drives navigation.
function cloth(m: Model, c: number, rings: Ring[], x = 0) {
  const g = new T.BufferGeometry(),
    p: number[] = [],
    idx: number[] = [];
  const sides = 14;
  rings.forEach(([y, w, d, z = 0], j) => {
    for (let k = 0; k < sides; k++) {
      const angle = (k * Math.PI * 2) / sides,
        crinkle = 1 + 0.04 * Math.sin(j * 11 + k * 4);
      p.push(
        Math.sin(angle) * w * crinkle,
        y + Math.cos(angle * 3 + j) * 0.004,
        z + Math.cos(angle) * d * crinkle,
      );
      if (j) {
        const a = (j - 1) * sides + k,
          b = (j - 1) * sides + ((k + 1) % sides);
        idx.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  });
  g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  m.add(g, c, x, 0, 0);
  g.dispose();
}
export function actor(paint: Materials, outfit: number, hero = false, variant = 0) {
  const m = new Model(),
    o = outfits[outfit],
    skin = [0x663920, 0x56301f, 0x7d5033, 0x4c281b][variant % 4];
  const hair = 0x181311,
    leather = 0x4b3022,
    boot = 0x372a21;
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
  m.ball(hair, 0, 1.757, -0.003, 0.253, 0.198, 0.269, 0, 0, 0, true);
  m.ball(hair, 0, 1.701, 0.044, 0.239, 0.18, 0.186);
  if (hero) {
    for (let i = 0; i < 50; i++) {
      const a = i * 2.4,
        r = 0.112 * Math.sqrt(1 - (i / 50) ** 2);
      m.ball(
        i % 3 ? 0x201a17 : hair,
        r * Math.sin(a),
        1.741 + i * 0.002,
        r * Math.cos(a),
        0.051,
        0.052,
        0.061,
      );
    }
    m.ball(0x241812, 0, 1.582, -0.078, 0.193, 0.115, 0.148);
    m.box(leather, 0.009, 1.241, 0.145, 0.069, 0.639, 0.027, "plain", 0, 0, -0.59);
    m.box(0x886341, 0.028, 1.265, 0.16, 0.008, 0.63, 0.006, "plain", 0, 0, -0.59);
    m.box(steel, 0.091, 1.37, 0.17, 0.077, 0.052, 0.015, "plain", 0, 0, -0.59);
    m.box(leather, -0.182, 1.021, 0.133, 0.114, 0.226, 0.089, "plain", -0.11, 0, -0.12);
    m.box(0x90603e, -0.18, 1.065, 0.185, 0.114, 0.09, 0.027);
    for (const k of [-1, 1]) {
      m.box(0x73563b, k * 0.086, 0.913, 0.129, 0.121, 0.087, 0.022, "plain", 0, k * 0.31, 0.02);
      m.box(o.pants, k * 0.086, 0.924, 0.144, 0.131, 0.04, 0.016, "plain", 0, k * 0.31, 0.02);
    }
  }
  m.ball(leather, 0, 0.97, 0, 0.395, 0.07, 0.308);
  m.ball(o.cloth, 0, 1.519, 0, 0.337, 0.134, 0.307);
  m.ball(o.cloth, -0.041, 1.489, 0.064, 0.353, 0.099, 0.217, 0.1, 0.04, 0.22);
  if (hero)
    for (let i = 0; i < 6; i++)
      m.line(0xb65c41, [-0.148, 1.508 + i * 0.008, 0.104], [0.084, 1.449 + i * 0.01, 0.122], 0.003);
  if (hero) {
    m.box(o.cloth, -0.133, 1.325, 0.181, 0.109, 0.436, 0.035, "plain", -0.21, -0.08, -0.31);
    m.box(o.cloth, -0.189, 1.363, 0.174, 0.087, 0.336, 0.042, "plain", -0.26, 0.2, -0.63);
    for (const j of [0, 1, 2])
      m.box(
        0xd98654,
        -0.18 + j * 0.007,
        1.16 + j * 0.018,
        0.235 - j * 0.004,
        0.103,
        0.006,
        0.004,
        "plain",
        -0.2,
        -0.08,
        -0.31,
      );
  }
  m.finish(paint, torso);
  const legs: T.Group[] = [],
    arms: T.Group[] = [],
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
    m.box(o.pants, k * 0.088, -0.216, 0.008, 0.063, 0.171, 0.145, "plain", -0.1);
    m.box(o.pants, k * 0.094, -0.164, 0.007, 0.073, 0.065, 0.164);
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
    m.box(ink, 0, -0.463, -0.042, 0.149, 0.036, 0.263);
    if (hero) for (const j of [0, 1, 2]) m.box(0x896849, 0, -0.302 - 0.024 * j, -0.069, 0.106, 0.011, 0.012);
    const knee = m.finish(paint);
    knee.position.y = -0.42;
    leg.add(knee);
    knees.push(knee);
    m.ball(o.shirt, 0, 0, 0, 0.178, 0.175, 0.182);
    cloth(m, o.shirt, [
      [-0.306, 0.068, 0.075],
      [-0.299, 0.081, 0.086],
      [-0.252, 0.083, 0.083],
      [-0.231, 0.073, 0.08],
      [-0.126, 0.089, 0.092],
      [0, 0.089, 0.09],
    ]);
    m.tube(skin, 0, -0.395, -0.023, 0.044, 0.249, 0.066, 0.17);
    m.ball(skin, 0, -0.503, -0.05, 0.082, 0.088, 0.092);
    m.ball(skin, 0, -0.568, -0.062, 0.082, 0.159, 0.101, 0.19);
    m.tube(k === 1 ? ink : leather, 0, -0.475, -0.037, 0.05, 0.051, 0.05, 0.17);
    const arm = m.finish(paint);
    arm.position.set(k * 0.218, 1.406, 0);
    torso.add(arm);
    arms.push(arm);
  }
  m.box(ink, 0, -0.61, -0.29, 0.064, 0.11, 0.62);
  m.box(0x393f41, 0, -0.551, -0.18, 0.081, 0.088, 0.24);
  m.box(ink, 0, -0.714, -0.3, 0.067, 0.21, 0.106, "plain", -0.21);
  const gun = m.finish(paint);
  gun.rotation.x = -1.5;
  gun.position.set(0, -0.58, -0.62);
  arms[1].add(gun);
  const animate = (
    phase: number,
    move: number,
    aim: boolean,
    helm: boolean,
    swim: boolean,
    climb: boolean,
    elevation = 0,
  ) => {
    gun.visible = aim;
    const swing = Math.sin(phase) * move;
    root.rotation.x = swim ? -1.14 : 0;
    torso.rotation.y = (aim ? 0.025 : 0.12) * swing;
    torso.position.y = 0.022 * Math.abs(swing);
    for (let j = 0; j < 2; j++) {
      const sign = j === 0 ? -1 : 1;
      legs[j].rotation.x = sign * swing * 0.56 + (climb ? 0.54 : 0.06);
      knees[j].rotation.x = -0.06 - Math.max(0, Math.cos(phase) * sign) * move * 0.63 - (climb ? 0.48 : 0);
      arms[j].rotation.x = swim
        ? phase + Math.PI * j
        : climb
          ? 2.39 + sign * 0.5 * swing
          : aim
            ? 1.51 + elevation
            : helm
              ? 1.02
              : -sign * swing * 0.59 + 0.065;
      arms[j].rotation.z = sign * (aim ? -0.21 : helm ? -0.16 : 0.137);
      arms[j].rotation.y = aim ? sign * 0.23 : 0;
    }
  };
  animate(0, 0, false, false, false, false);
  return { root, animate };
}
