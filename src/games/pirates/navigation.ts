import type { Player } from "./empire";
import { distance, type Point } from "./world";

export function radarRange(mode: Player["mode"], speed: number) {
  if (mode === "air") return 156;
  if (mode === "helm") return 96 + Math.min(25, Math.abs(speed) * 1.5);
  if (mode === "car") return 72;
  return 52;
}

// The indicator stays just inside the compass. Very close targets are
// displaced slightly to keep the player arrow and the marker legible.
export function radarMark(player: Point, goal: Point, radius: number) {
  const meters = distance(player, goal);
  const edge = 0.74 * radius;
  const scale = meters ? Math.min(edge, Math.max(0.25 * radius, meters)) / meters : 0;
  return {
    x: player.x + (goal.x - player.x) * scale,
    z: player.z + (goal.z - player.z) * scale,
    outside: meters > edge,
    meters,
  };
}
