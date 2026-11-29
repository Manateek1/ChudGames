import * as T from "three";
import { seededRandom } from "../../engine/math";

export function addFootpath(scene: T.Scene) {
  // A single ribbon follows the banks. Irregular shoulders and flecks of gravel
  // soften the transition between the tread and the meadow.
  const route = [
    [-6.4, -4.18],
    [-3.1, -4.35],
    [-0.9, -4.58],
    [2.0, -4.49],
    [5.3, -4.57],
    [7.3, -3.42],
    [7.65, -1.2],
    [7.61, 1.55],
    [6.9, 3.14],
    [5.57, 4.78],
    [3.47, 5.35],
    [0.2, 5.18],
    [-2.56, 4.96],
    [-5.9, 5.25],
    [-7.51, 4.41],
    [-7.63, 2.38],
    [-7.65, -0.65],
    [-7.35, -3.0],
  ];
  const curve = new T.CatmullRomCurve3(
    route.map(([x, z]) => new T.Vector3(x, 0, z)),
    true,
  );
  const pos: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    random = seededRandom(71);
  const tone = new T.Color();
  for (let i = 0; i <= 200; i++) {
    const u = i / 200,
      point = curve.getPointAt(u),
      tangent = curve.getTangentAt(u);
    const w = 0.44 + 0.08 * Math.sin(u * 26) + 0.06 * Math.sin(u * 48);
    for (const t of [-1, -0.84, -0.4, 0, 0.43, 0.87, 1]) {
      const offset = t * (w + (Math.abs(t) > 0.8 ? random() * 0.11 : 0));
      pos.push(point.x + tangent.z * offset, 0.104 + 0.018 * (1 - Math.abs(t)), point.z - tangent.x * offset);
      tone.set(Math.abs(t) === 1 ? "#a7a359" : Math.abs(t) > 0.8 ? "#d4b87a" : "#e1c58f");
      tone.offsetHSL(0, 0, (random() - 0.5) * 0.046);
      colors.push(tone.r, tone.g, tone.b);
    }
    if (i > 0)
      for (let j = 0; j < 6; j++) {
        const a = (i - 1) * 7 + j,
          b = a + 7;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const trail = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 1 }),
  );
  trail.receiveShadow = true;
  scene.add(trail);
}
