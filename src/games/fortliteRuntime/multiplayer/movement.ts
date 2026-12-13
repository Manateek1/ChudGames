import { PARACHUTE_STEER_SPEED, PLAYER_MOVE_SPEED, PLAYER_SPRINT_SPEED } from '../constants';
import { FIXED_TIMESTEP } from '../content';

export function travelPerInput(sprint: boolean, steering = false): number {
  return (steering ? PARACHUTE_STEER_SPEED : sprint ? PLAYER_SPRINT_SPEED : PLAYER_MOVE_SPEED) * FIXED_TIMESTEP;
}

// Project the movement that survived terrain drag and collision sliding back
// into camera space. The server still bounds and integrates each input.
export function movementInput(dx: number, dz: number, yaw: number, distance: number) {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return { x: (dz * sin - dx * cos) / distance, z: (dx * sin + dz * cos) / distance };
}

export function advancePosition(position: [number, number, number], move: { x: number; z: number },
  yaw: number, distance: number) {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const scale = distance / Math.max(1, Math.hypot(move.x, move.z));
  position[0] += (-cos * move.x + sin * move.z) * scale;
  position[2] += (sin * move.x + cos * move.z) * scale;
}
