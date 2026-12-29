import { clamp, type Pose } from "./world";

// Components are (wave vector x,z, angular speed, amplitude in metres).
// Both the shader and the simulation sample these exact phases. The quay
// shelters the landing and the swell builds progressively in open water.
export const swells = [
  [0.181, 0.126, 1.38, 0.49],
  [-0.124, 0.298, 1.77, 0.285],
  [0.347, -0.221, 2.03, 0.168],
  [0.64, 0.381, 2.68, 0.087],
] as const;
export function seaHeight(x: number, z: number, time: number) {
  const u = clamp((x + 2) / 55, 0, 1);
  const exposure = 0.215 + 0.785 * u * u * (3 - 2 * u);
  let h = 0;
  for (const [kx, kz, speed, amp] of swells) h += amp * Math.sin(x * kx + z * kz + time * speed);
  return h * exposure;
}

// Fit a rigid hull to the water at the bow, stern and both gunwales.
export function attitude(b: Pose, time: number, length: number, width: number) {
  const sn = Math.sin(b.yaw),
    cs = Math.cos(b.yaw);
  const dx = length * sn * 0.4,
    dz = -length * cs * 0.4;
  const x = width * cs * 0.5,
    z = width * sn * 0.5;
  const pitch = (seaHeight(b.x + dx, b.z + dz, time) - seaHeight(b.x - dx, b.z - dz, time)) / (length * 0.8);
  const roll = (seaHeight(b.x + x, b.z + z, time) - seaHeight(b.x - x, b.z - z, time)) / width;
  return { pitch: clamp(pitch, -0.095, 0.095), roll: clamp(roll, -0.13, 0.13) };
}
