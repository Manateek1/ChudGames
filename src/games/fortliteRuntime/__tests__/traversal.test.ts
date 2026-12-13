import { describe, expect, it } from 'vitest';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { createBuildGeometry } from '../buildVisuals';
import { FLOOR_THICKNESS, RAMP_HEIGHT, RAMP_LENGTH } from '../constants';
import { ACTOR_RADIUS, MAP_RADIUS } from '../content';
import { createBuildingSurfaces, createLighthouseOverlook } from '../locations';
import { SeededRandom } from '../math';
import { advancePosition, movementInput, travelPerInput } from '../multiplayer/movement';
import { LocalPlayerPredictor } from '../multiplayer/prediction';
import { IslandTerrain } from '../terrain';
import { blocksBody, groundBelow, pieceHeight, STEP_UP } from '../traversal';

describe('FortLite traversal', () => {
  it.each([0, 1, 2, 3])('matches the rendered ramp at quarter turn %i', quarter => {
    const yaw = quarter * Math.PI / 2;
    const mesh = new Mesh(createBuildGeometry('ramp'), new MeshBasicMaterial({ side: DoubleSide }));
    mesh.rotation.y = yaw;
    mesh.position.set(-7, RAMP_HEIGHT / 2, 12);
    mesh.updateMatrixWorld();
    const ramp = { pieceType: 'ramp' as const, position: mesh.position, yaw };
    let feet = 0;
    for (let i = 0; i <= 20; i++) {
      const point = mesh.localToWorld(new Vector3(0.6, 10, (0.5 - i / 20) * (RAMP_LENGTH - 0.02)));
      const hit = new Raycaster(point, new Vector3(0, -1, 0)).intersectObject(mesh)[0];
      feet = groundBelow(point.x, point.z, feet + STEP_UP, 0, [], [ramp]);
      expect(feet).toBeCloseTo(hit.point.y, 4);
    }
    const edge = mesh.localToWorld(new Vector3(0, 0, -RAMP_LENGTH / 2));
    expect(pieceHeight(ramp, edge.x, edge.z)).toBeCloseTo(RAMP_HEIGHT, 5);
    mesh.geometry.dispose();
    mesh.material.dispose();
  });

  it('keeps feet below overhead floors and permits walking under elevated walls', () => {
    const floor = { pieceType: 'floor' as const, position: new Vector3(0, 3 - FLOOR_THICKNESS / 2, 0), yaw: 0 };
    expect(groundBelow(0, 0, STEP_UP, 0, [], [floor])).toBe(0);
    expect(groundBelow(0, 0, 3, 0, [], [floor])).toBe(3);
    expect(pieceHeight(floor, 4, 0)).toBe(-Infinity);
    const wall = { minX: -2, maxX: 2, minZ: -0.2, maxZ: 0.2, height: 7, minY: 3 };
    expect(blocksBody(wall, 0, 0, 0, ACTOR_RADIUS)).toBe(false);
    expect(blocksBody(wall, 0, 0, 3, ACTOR_RADIUS)).toBe(true);
  });

  it.each(['low', 'medium', 'high'] as const)('connects the beach path, deck and keeper doors on %s', quality => {
    const rng = new SeededRandom(1337);
    const terrain = new IslandTerrain(rng, MAP_RADIUS, quality);
    const west = -MAP_RADIUS * 0.6;
    const ground = (x: number, z: number) => Math.max(0, terrain.sampleHeight(x, z));
    const textures = createBuildingSurfaces();
    const site = createLighthouseOverlook(new Vector3(west, 0, 0), rng, ground, textures);
    function walk(x: number, z: number, dx: number, dz: number, steps: number) {
      let feet = ground(x, z);
      for (let i = 0; i < steps; i++) {
        x += dx;
        z += dz;
        expect(site.obstacles.some(o => blocksBody(o, x, z, feet, ACTOR_RADIUS)), `blocked at ${x}, ${z}`).toBe(false);
        const next = groundBelow(x, z, feet + STEP_UP, ground(x, z), site.walkableSurfaces, []);
        expect(Math.abs(next - feet)).toBeLessThanOrEqual(STEP_UP);
        feet = next;
      }
      return feet;
    }
    const deck = walk(west - 26, 0, 0.25, 0, 75);
    expect(deck).toBeCloseTo(site.lootSpawnPoints.at(-1)!.y - 0.5);
    const floor = walk(west + 12, -4, 0, 0.25, 36);
    expect(floor).toBeCloseTo(site.lootSpawnPoints[0].y - 0.5);
    expect(walk(west + 12, 14, 0, -0.25, 36)).toBeCloseTo(floor);
    terrain.dispose();
    textures.roof.dispose();
    textures.siding.dispose();
  });

  it('replays unacknowledged walking inputs without repeating parachute steering', () => {
    const predictor = new LocalPlayerPredictor();
    const input = { move: { x: 1, z: 0 }, yaw: 0, sprint: true, steering: true };
    const acknowledged = predictor.recordInput(input);
    predictor.recordInput(input);
    predictor.recordInput({ ...input, steering: false });
    const pos = predictor.reconcile({ position: [4, 0, 2], spawnState: 'grounded', lastInputSeq: acknowledged });
    expect(pos).toEqual([3.6, 0, 2]);
  });

  it('preserves a wall slide when projecting movement back into camera space', () => {
    const pos: [number, number, number] = [0, 0, 0];
    const distance = travelPerInput(true);
    const move = movementInput(-0.24, 0, 2.1, distance);
    advancePosition(pos, move, 2.1, distance);
    expect(pos[0]).toBeCloseTo(-0.24);
    expect(pos[2]).toBeCloseTo(0);
  });
});
