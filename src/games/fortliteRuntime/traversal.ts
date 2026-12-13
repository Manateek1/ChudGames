import { FLOOR_SIZE, FLOOR_THICKNESS, RAMP_HEIGHT, RAMP_LENGTH, RAMP_THICKNESS, RAMP_WIDTH } from './constants';
import type { WalkableSurface } from './locations';
import type { BuildPiece, ObstacleBox } from './types';

export const STEP_UP = 0.62;
export const BODY_HEIGHT = 2.62;
type Piece = Pick<BuildPiece, 'pieceType' | 'position' | 'yaw'>;

// Match the rendered wedge, including its short vertical lip. Three.js yaw
// rotates local +Z toward +X. The high edge is at local -Z.
export function pieceHeight(piece: Piece, x: number, z: number): number {
  const dx = x - piece.position.x;
  const dz = z - piece.position.z;
  if (piece.pieceType === 'floor') {
    return Math.abs(dx) <= FLOOR_SIZE / 2 && Math.abs(dz) <= FLOOR_SIZE / 2
      ? piece.position.y + FLOOR_THICKNESS / 2 : -Infinity;
  }
  if (piece.pieceType !== 'ramp') return -Infinity;
  const cos = Math.cos(piece.yaw);
  const sin = Math.sin(piece.yaw);
  const across = dx * cos - dz * sin;
  const along = dx * sin + dz * cos;
  if (Math.abs(across) > RAMP_WIDTH / 2 + 1e-6 || Math.abs(along) > RAMP_LENGTH / 2 + 1e-6) return -Infinity;
  return piece.position.y - RAMP_HEIGHT / 2 + RAMP_THICKNESS
    + (0.5 - along / RAMP_LENGTH) * (RAMP_HEIGHT - RAMP_THICKNESS);
}

export function surfaceHeight(surface: WalkableSurface, x: number, z: number): number {
  if (x < surface.minX || x > surface.maxX || z < surface.minZ || z > surface.maxZ) return -Infinity;
  if (!surface.ridgeRise) return surface.height;
  const u = (x - surface.minX) / (surface.maxX - surface.minX);
  return surface.height + surface.ridgeRise * (1 - Math.abs(u * 2 - 1));
}

export function groundBelow(x: number, z: number, ceiling: number, terrain: number,
  surfaces: readonly WalkableSurface[], pieces: readonly Piece[]): number {
  let y = terrain;
  for (const surface of surfaces) {
    if (ceiling < surface.minApproachY) continue;
    const top = surfaceHeight(surface, x, z);
    if (top > y && top <= ceiling) y = top;
  }
  for (const piece of pieces) {
    const top = pieceHeight(piece, x, z);
    if (top > y && top <= ceiling) y = top;
  }
  return y;
}

export function blocksBody(box: Omit<ObstacleBox, 'mesh'>, x: number, z: number, feet: number, radius: number) {
  if (feet + 0.02 >= box.height || (box.minY !== undefined && feet + BODY_HEIGHT <= box.minY)) return false;
  const dx = Math.max(box.minX - x, 0, x - box.maxX);
  const dz = Math.max(box.minZ - z, 0, z - box.maxZ);
  return dx * dx + dz * dz < radius * radius;
}
