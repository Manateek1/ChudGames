import * as T from "three";
import { seededRandom } from "../../engine/math";

function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "#ffffe8");
  g.addColorStop(0.09, "#fff1ad");
  g.addColorStop(0.3, "#f9ad4180");
  g.addColorStop(1, "#ff981a00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(canvas);
}
export function eveningLights(scene: T.Scene) {
  const map = glowTexture();
  const material = new T.SpriteMaterial({
    map,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const group = new T.Group();
  scene.add(group);
  const lantern = (x: number, y: number, z: number, r: number) => {
    const glow = new T.Sprite(material);
    glow.position.set(x, y, z);
    glow.scale.setScalar(r);
    group.add(glow);
    return glow;
  };
  for (const x of [-7.17, -3.13]) lantern(x, 2.09, -3.19, 1.35);
  const festival = Array.from({ length: 8 }, (_, i) =>
    lantern(
      -4 + (i * 3 + 1) * 0.287,
      2.44 - 0.31 * Math.sin((((i * 3 + 1) % 12) * Math.PI) / 12),
      6.12,
      0.95,
    ),
  );
  const watchMaterial = material.clone();
  festival.forEach((s) => {
    s.material = watchMaterial;
  });
  const random = seededRandom(213);
  const flies = Array.from({ length: 21 }, () => {
    const x = (random() - 0.5) * 14,
      z = (random() - 0.5) * 7,
      phase = random() * Math.PI * 2;
    return { glow: lantern(x, 0.6, z, 0.15), x, z, phase };
  });
  return {
    update(dusk: number, time: number, stamps: number, lowDawn: boolean) {
      group.visible = dusk > 0.08 || lowDawn;
      if (!group.visible) return;
      material.opacity = dusk;
      watchMaterial.opacity = lowDawn ? 1 : dusk;
      watchMaterial.color.setHex(lowDawn ? 0xff382b : 0xffffff);
      festival.forEach((s) => {
        s.visible = stamps >= 1;
      });
      flies.forEach(({ glow, x, z, phase }) => {
        const a = time * 0.59 + phase;
        glow.position.set(x + 0.41 * Math.sin(a), 0.52 + 0.24 * Math.cos(a * 1.8), z + 0.27 * Math.cos(a));
        glow.scale.setScalar(0.06 + 0.12 * (0.5 + 0.5 * Math.sin(a * 1.9)));
      });
    },
    dispose() {
      map.dispose();
      watchMaterial.dispose();
      material.dispose();
    },
  };
}
