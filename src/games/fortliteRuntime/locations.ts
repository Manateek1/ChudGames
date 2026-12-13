import * as THREE from 'three';
import type { ObstacleBox } from './types';
import { SeededRandom } from './math';
import { createTileTexture, tileNoise } from './surfaceTextures';

export function createBuildingSurfaces() {
  const siding = createTileTexture(128, (u, v) => {
    const grain = tileNoise(u, v, 27) * 0.12;
    const weathering = tileNoise(u, v, 4) * 0.18;
    const board = (v * 15) % 1;
    const framing = u > 0.24 && u < 0.76 && v > 0.42 && v < 0.77;
    const shutter = u > 0.29 && u < 0.71 && v > 0.45 && v < 0.74;
    if (shutter) return 0.27 + grain + (((v * 82) % 1) < 0.36 ? 0.12 : 0);
    if (framing || (v > 0.13 && v < 0.16)) return 0.81 + grain;
    const foundation = v < 0.13;
    return (foundation ? 0.40 : 0.64) + grain + weathering - (board < 0.10 ? 0.14 : 0);
  }, 'Weathered siding and storm shutters');

  const roof = createTileTexture(64, (u, v) => {
    const seam = u < 0.07 || u > 0.94;
    const grain = tileNoise(u, v, 16) * 0.16 + tileNoise(u, v, 5) * 0.13;
    return (seam ? 0.40 : 0.69) + grain;
  }, 'Standing seam metal');
  roof.repeat.set(0.83, 0.32);
  return { siding, roof };
}

type BuildingSurfaces = ReturnType<typeof createBuildingSurfaces>;

export interface WalkableSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  minApproachY: number;
  ridgeRise?: number;
}

export interface LocationResult {
  meshes: THREE.Object3D[];
  obstacles: ObstacleBox[];
  lootSpawnPoints: THREE.Vector3[];
  walkableSurfaces: WalkableSurface[];
  raycastTargets: THREE.Object3D[];
  cameraObstacles: THREE.Object3D[];
}

function createBoxMesh(width: number, height: number, depth: number, color: number, map: THREE.Texture | null = null): THREE.Mesh {
  const geom = new THREE.BoxGeometry(width, height, depth);
  const mat = new THREE.MeshLambertMaterial({ color, map });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeWall(pos: THREE.Vector3, width: number, height: number, thickness: number, color: number, yaw = 0, siding: THREE.Texture | null = null) {
  const mesh = createBoxMesh(width, height, thickness, color, siding);
  if (siding) {
    const uv = mesh.geometry.attributes.uv;
    // BoxGeometry's front and back faces occupy the final two groups.
    for (let i = 16; i < uv.count; i += 1) {
      uv.setX(i, uv.getX(i) * Math.max(1, Math.round(width / 4)));
    }
  }
  mesh.position.copy(pos);
  mesh.position.y += height / 2;
  mesh.rotation.y = yaw;
  
  // Create a container to handle obstacle rotation properly if it's axis aligned, but for this simple version we assume axis aligned if yaw is 0, 90.
  // Actually, ObstacleBox is AABB. We need to calculate bounds properly.
  const isRotated = Math.abs(Math.sin(yaw)) > 0.5;
  const boundX = isRotated ? thickness : width;
  const boundZ = isRotated ? width : thickness;
  
  const obstacle: ObstacleBox = {
    minX: pos.x - boundX / 2,
    maxX: pos.x + boundX / 2,
    minZ: pos.z - boundZ / 2,
    maxZ: pos.z + boundZ / 2,
    height: pos.y + height,
    mesh
  };
  return { mesh, obstacle };
}

function makeFloor(pos: THREE.Vector3, sizeX: number, sizeZ: number, thickness: number, color: number) {
  const mesh = createBoxMesh(sizeX, thickness, sizeZ, color);
  mesh.position.copy(pos);
  const obstacle: ObstacleBox = {
    minX: pos.x - sizeX / 2,
    maxX: pos.x + sizeX / 2,
    minZ: pos.z - sizeZ / 2,
    maxZ: pos.z + sizeZ / 2,
    height: pos.y + thickness / 2,
    mesh
  };
  const walkable: WalkableSurface = {
    minX: pos.x - sizeX / 2,
    maxX: pos.x + sizeX / 2,
    minZ: pos.z - sizeZ / 2,
    maxZ: pos.z + sizeZ / 2,
    height: pos.y + thickness / 2,
    minApproachY: pos.y - thickness / 2 - 1
  };
  return { mesh, obstacle, walkable };
}

function addFoundation(result: LocationResult, x: number, z: number, width: number, depth: number,
  bottom: number, top: number, color: number) {
  const slab = makeFloor(new THREE.Vector3(x, (top + bottom) / 2, z), width, depth, top - bottom, color);
  // Only the top is walkable. A solid wall collider here would stop the
  // player's radius a metre before their feet could reach the next tread.
  result.meshes.push(slab.mesh);
  result.raycastTargets.push(slab.mesh);
  result.walkableSurfaces.push(slab.walkable);
}

function makeRoof(pos: THREE.Vector3, sizeX: number, sizeZ: number, thickness: number, roofMap: THREE.Texture) {
  const mesh = createBoxMesh(sizeX, thickness, sizeZ, 0x566472, roofMap);
  const uv = mesh.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) * sizeX, uv.getY(i) * sizeZ);
  }
  mesh.position.copy(pos);
  return { mesh };
}

function makePitchedRoof(pos: THREE.Vector3, sizeX: number, sizeZ: number, peakHeight: number, roofMap: THREE.Texture) {
  const shape = new THREE.Shape();
  shape.moveTo(-sizeX / 2, 0);
  shape.lineTo(sizeX / 2, 0);
  shape.lineTo(0, peakHeight);
  shape.lineTo(-sizeX / 2, 0);

  const extrudeSettings = {
    depth: sizeZ,
    bevelEnabled: false
  };
  const geom = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  geom.center();
  // Orient the seams along the slope.
  const vertices = geom.attributes.position;
  const uv = geom.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, vertices.getZ(i), vertices.getY(i));
  }
  const mat = new THREE.MeshLambertMaterial({ color: 0x635b57, map: roofMap });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.copy(pos);
  return { mesh };
}

function buildBasicStructure(center: THREE.Vector3, width: number, depth: number, height: number, wallColor: number, hasPitchedRoof: boolean, surfaces: BuildingSurfaces, terrain: (x: number, z: number) => number): LocationResult {
  const result: LocationResult = {
    meshes: [], obstacles: [], lootSpawnPoints: [], walkableSurfaces: [], raycastTargets: [], cameraObstacles: []
  };

  const thickness = 0.4;
  
  // A single level foundation clears the uphill corners instead of burying
  // the door on one side and leaving a floating slab on the other.
  let bottom = center.y;
  let floorY = center.y;
  for (let x = -width / 2; x <= width / 2; x += 1) {
    for (let z = -depth / 2; z <= depth / 2; z += 1) {
      const y = terrain(center.x + x, center.z + z);
      bottom = Math.min(bottom, y);
      floorY = Math.max(floorY, y);
    }
  }
  floorY += 0.12;
  center.y = floorY - thickness;
  addFoundation(result, center.x, center.z, width, depth, bottom - 0.3, floorY, 0x68645c);

  // Walls (North, South, East, West)
  // Two open entrances, wide enough for the player collider and the camera.
  const opening = 3.6;
  const side = (width - opening) / 2;
  for (const sign of [-1, 1]) {
    const edge = center.z + sign * depth / 2;
    const z = edge - sign * thickness / 2;
    for (const direction of [-1, 1]) {
      const x = center.x + direction * (opening + side) / 2;
      const panel = makeWall(new THREE.Vector3(x, floorY, z), side, height, thickness, wallColor, 0, surfaces.siding);
      result.meshes.push(panel.mesh);
      result.obstacles.push(panel.obstacle);
      result.raycastTargets.push(panel.mesh);
      result.cameraObstacles.push(panel.mesh);
    }
    const header = createBoxMesh(opening, height - 3.25, thickness, wallColor);
    header.position.set(center.x, floorY + (height + 3.25) / 2, z);
    result.meshes.push(header);
    result.raycastTargets.push(header);
    result.cameraObstacles.push(header);
    const outside = terrain(center.x, edge + sign * 3);
    const n = Math.max(1, Math.ceil((floorY - outside) / 0.44));
    for (let i = 0; i < n; i++) {
      const treadZ = edge + sign * (i + 0.5) * 3 / n;
      const top = THREE.MathUtils.lerp(floorY, outside, (i + 0.5) / n);
      const ground = terrain(center.x, treadZ);
      const low = Math.min(ground, terrain(center.x - opening / 2, treadZ), terrain(center.x + opening / 2, treadZ));
      if (top > ground) addFoundation(result, center.x, treadZ, opening, 3 / n, low - 0.4, top, 0x827768);
    }
  }
  const eWall = makeWall(new THREE.Vector3(center.x + width / 2 - thickness / 2, center.y + thickness, center.z), depth, height, thickness, wallColor, Math.PI / 2, surfaces.siding);
  const wWall = makeWall(new THREE.Vector3(center.x - width / 2 + thickness / 2, center.y + thickness, center.z), depth, height, thickness, wallColor, Math.PI / 2, surfaces.siding);

  for (const w of [eWall, wWall]) {
    result.meshes.push(w.mesh);
    result.obstacles.push(w.obstacle);
    result.raycastTargets.push(w.mesh);
    result.cameraObstacles.push(w.mesh);
  }

  // Roof
  if (hasPitchedRoof) {
    const roof = makePitchedRoof(new THREE.Vector3(center.x, center.y + height + thickness + 1.5, center.z), width + 1, depth + 1, 3, surfaces.roof);
    result.meshes.push(roof.mesh);
    result.raycastTargets.push(roof.mesh);
    result.cameraObstacles.push(roof.mesh);
  } else {
    const roof = makeRoof(new THREE.Vector3(center.x, center.y + height + thickness + 0.2, center.z), width + 1, depth + 1, 0.4, surfaces.roof);
    result.meshes.push(roof.mesh);
    result.raycastTargets.push(roof.mesh);
    result.cameraObstacles.push(roof.mesh);
  }

  // A player descending from above lands on the actual roof slope.
  result.walkableSurfaces.push({
    minX: center.x - (width + 1) / 2, maxX: center.x + (width + 1) / 2,
    minZ: center.z - (depth + 1) / 2, maxZ: center.z + (depth + 1) / 2,
    height: floorY + height + (hasPitchedRoof ? 0 : 0.4),
    minApproachY: floorY + height - 0.5,
    ridgeRise: hasPitchedRoof ? 3 : 0
  });

  // Loot inside
  result.lootSpawnPoints.push(new THREE.Vector3(center.x, center.y + thickness + 0.5, center.z));

  return result;
}

export function createHarborDistrict(center: THREE.Vector3, rng: SeededRandom, heightSampler: (x: number, z: number) => number, surfaces: BuildingSurfaces): LocationResult {
  const result: LocationResult = {
    meshes: [], obstacles: [], lootSpawnPoints: [], walkableSurfaces: [], raycastTargets: [], cameraObstacles: []
  };

  const merge = (r: LocationResult) => {
    result.meshes.push(...r.meshes);
    result.obstacles.push(...r.obstacles);
    result.lootSpawnPoints.push(...r.lootSpawnPoints);
    result.walkableSurfaces.push(...r.walkableSurfaces);
    result.raycastTargets.push(...r.raycastTargets);
    result.cameraObstacles.push(...r.cameraObstacles);
  };

  // Warehouses
  const y1 = heightSampler(center.x - 15, center.z - 15);
  merge(buildBasicStructure(new THREE.Vector3(center.x - 15, y1, center.z - 15), 20, 14, 7, 0x7a8a96, false, surfaces, heightSampler));
  
  const y2 = heightSampler(center.x + 15, center.z - 15);
  merge(buildBasicStructure(new THREE.Vector3(center.x + 15, y2, center.z - 15), 20, 14, 7, 0x7a8a96, false, surfaces, heightSampler));

  // Dock
  const dockY = Math.min(heightSampler(center.x, center.z + 10), -0.5);
  const dock = makeFloor(new THREE.Vector3(center.x, dockY, center.z + 20), 6, 30, 1, 0x8c6a3e);
  result.meshes.push(dock.mesh);
  result.obstacles.push(dock.obstacle);
  result.walkableSurfaces.push(dock.walkable);
  result.raycastTargets.push(dock.mesh);
  result.lootSpawnPoints.push(new THREE.Vector3(center.x, dockY + 1, center.z + 25));

  // Crates
  for (let i = 0; i < 4; i++) {
    const cx = center.x + rng.range(-2, 2);
    const cz = center.z + 10 + rng.range(0, 20);
    const crate = makeWall(new THREE.Vector3(cx, dockY + 1.5, cz), 2, 2, 2, 0x664422);
    result.meshes.push(crate.mesh);
    result.obstacles.push(crate.obstacle);
    result.raycastTargets.push(crate.mesh);
    result.cameraObstacles.push(crate.mesh);
  }

  // Crane
  const craneGeom = new THREE.CylinderGeometry(0.5, 0.5, 18);
  const craneMat = new THREE.MeshLambertMaterial({ color: 0xccaa11 });
  const craneMesh = new THREE.Mesh(craneGeom, craneMat);
  craneMesh.position.set(center.x - 4, dockY + 9, center.z + 30);
  craneMesh.castShadow = true;
  result.meshes.push(craneMesh);
  result.raycastTargets.push(craneMesh);

  const boomGeom = new THREE.BoxGeometry(1, 12, 0.4);
  const boomMesh = new THREE.Mesh(boomGeom, craneMat);
  boomMesh.position.set(center.x - 4, dockY + 17, center.z + 25);
  boomMesh.rotation.x = Math.PI / 4;
  boomMesh.castShadow = true;
  result.meshes.push(boomMesh);
  result.raycastTargets.push(boomMesh);

  // Boathouses
  const by1 = heightSampler(center.x - 25, center.z + 5);
  merge(buildBasicStructure(new THREE.Vector3(center.x - 25, by1, center.z + 5), 8, 6, 4, 0x8c5a30, true, surfaces, heightSampler));

  const by2 = heightSampler(center.x + 25, center.z + 5);
  merge(buildBasicStructure(new THREE.Vector3(center.x + 25, by2, center.z + 5), 8, 6, 4, 0x8c5a30, true, surfaces, heightSampler));

  return result;
}

export function createHillSettlement(center: THREE.Vector3, rng: SeededRandom, heightSampler: (x: number, z: number) => number, surfaces: BuildingSurfaces): LocationResult {
  const result: LocationResult = {
    meshes: [], obstacles: [], lootSpawnPoints: [], walkableSurfaces: [], raycastTargets: [], cameraObstacles: []
  };

  const merge = (r: LocationResult) => {
    result.meshes.push(...r.meshes);
    result.obstacles.push(...r.obstacles);
    result.lootSpawnPoints.push(...r.lootSpawnPoints);
    result.walkableSurfaces.push(...r.walkableSurfaces);
    result.raycastTargets.push(...r.raycastTargets);
    result.cameraObstacles.push(...r.cameraObstacles);
  };

  // 4 Residential buildings
  const offsets = [
    new THREE.Vector3(-10, 0, -10),
    new THREE.Vector3(10, 0, -10),
    new THREE.Vector3(-10, 0, 10),
    new THREE.Vector3(10, 0, 10)
  ];

  for (const offset of offsets) {
    const pos = center.clone().add(offset);
    pos.y = heightSampler(pos.x, pos.z);
    merge(buildBasicStructure(pos, 8, 7, 5, 0x9a9080, true, surfaces, heightSampler));
  }

  // Stone walls
  const wallPos = new THREE.Vector3(center.x, heightSampler(center.x, center.z) + 0.75, center.z);
  const stoneWall = makeWall(wallPos, 6, 1.5, 0.4, 0x88919a, 0);
  result.meshes.push(stoneWall.mesh);
  result.obstacles.push(stoneWall.obstacle);
  result.raycastTargets.push(stoneWall.mesh);
  
  // Central well
  const wellGeom = new THREE.CylinderGeometry(1.2, 1.2, 1.5);
  const wellMat = new THREE.MeshLambertMaterial({ color: 0x5a5a5a });
  const wellMesh = new THREE.Mesh(wellGeom, wellMat);
  wellMesh.position.set(center.x, heightSampler(center.x, center.z) + 0.75, center.z);
  wellMesh.castShadow = true;
  result.meshes.push(wellMesh);
  result.raycastTargets.push(wellMesh);

  // Winding path patches
  const pathMat = new THREE.MeshLambertMaterial({ color: 0x9e8a6c });
  for (let i = 0; i < 4; i++) {
    const pathGeom = new THREE.CircleGeometry(3, 16);
    const pathMesh = new THREE.Mesh(pathGeom, pathMat);
    pathMesh.rotation.x = -Math.PI / 2;
    const px = center.x + rng.range(-15, 15);
    const pz = center.z + rng.range(-15, 15);
    pathMesh.position.set(px, heightSampler(px, pz) + 0.1, pz);
    pathMesh.receiveShadow = true;
    result.meshes.push(pathMesh);
  }

  return result;
}

export function createLighthouseOverlook(center: THREE.Vector3, rng: SeededRandom, heightSampler: (x: number, z: number) => number, surfaces: BuildingSurfaces): LocationResult {
  const result: LocationResult = {
    meshes: [], obstacles: [], lootSpawnPoints: [], walkableSurfaces: [], raycastTargets: [], cameraObstacles: []
  };

  const merge = (r: LocationResult) => {
    result.meshes.push(...r.meshes);
    result.obstacles.push(...r.obstacles);
    result.lootSpawnPoints.push(...r.lootSpawnPoints);
    result.walkableSurfaces.push(...r.walkableSurfaces);
    result.raycastTargets.push(...r.raycastTargets);
    result.cameraObstacles.push(...r.cameraObstacles);
  };

  const baseHeight = heightSampler(center.x, center.z);

  // Lighthouse Tower
  const towerGeom = new THREE.CylinderGeometry(2.5, 3.5, 22, 8);
  const towerMat = new THREE.MeshLambertMaterial({ color: 0xe8e2d8 });
  const towerMesh = new THREE.Mesh(towerGeom, towerMat);
  towerMesh.position.set(center.x, baseHeight + 11, center.z);
  towerMesh.castShadow = true;
  towerMesh.receiveShadow = true;
  result.meshes.push(towerMesh);
  result.raycastTargets.push(towerMesh);
  result.cameraObstacles.push(towerMesh);
  
  const obstacle: ObstacleBox = {
    minX: center.x - 3.5,
    maxX: center.x + 3.5,
    minZ: center.z - 3.5,
    maxZ: center.z + 3.5,
    height: baseHeight + 22,
    mesh: towerMesh
  };
  result.obstacles.push(obstacle);

  // Red accent band
  const bandGeom = new THREE.CylinderGeometry(2.6, 2.6, 1, 8);
  const bandMat = new THREE.MeshLambertMaterial({ color: 0xff4444 });
  const bandMesh = new THREE.Mesh(bandGeom, bandMat);
  bandMesh.position.set(center.x, baseHeight + 19, center.z);
  result.meshes.push(bandMesh);

  // Beacon Light
  const beaconGeom = new THREE.SphereGeometry(1.2);
  const beaconMat = new THREE.MeshLambertMaterial({ color: 0xffd385, emissive: 0xffd385, emissiveIntensity: 0.8 });
  const beaconMesh = new THREE.Mesh(beaconGeom, beaconMat);
  beaconMesh.position.set(center.x, baseHeight + 23, center.z);
  result.meshes.push(beaconMesh);

  // Keeper's House
  const houseX = center.x + 12;
  const houseZ = center.z + 5;
  const houseY = heightSampler(houseX, houseZ);
  merge(buildBasicStructure(new THREE.Vector3(houseX, houseY, houseZ), 10, 8, 4.5, 0xb8a888, true, surfaces, heightSampler));
  


  // Rocks
  const rockGeom = new THREE.DodecahedronGeometry(1);
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x666666 });
  for (let i = 0; i < 6; i++) {
    const rx = center.x + rng.range(-20, 20);
    const rz = center.z + rng.range(-20, 20);
    const ry = heightSampler(rx, rz);
    const scale = rng.range(1.5, 4);
    
    const rockMesh = new THREE.Mesh(rockGeom, rockMat);
    rockMesh.position.set(rx, ry + scale / 2, rz);
    rockMesh.scale.set(scale, scale, scale);
    rockMesh.rotation.set(rng.range(0, Math.PI), rng.range(0, Math.PI), rng.range(0, Math.PI));
    rockMesh.castShadow = true;
    rockMesh.receiveShadow = true;
    // Keep the lookout approach and keeper's house entrances clear.
    if (rx < center.x && Math.abs(rz - center.z) < 6 + scale) continue;
    if (Math.abs(rx - houseX) < 6 + scale && Math.abs(rz - houseZ) < 11 + scale) continue;
    result.meshes.push(rockMesh);
    result.raycastTargets.push(rockMesh);
    result.cameraObstacles.push(rockMesh);
    
    result.obstacles.push({
      minX: rx - scale,
      maxX: rx + scale,
      minZ: rz - scale,
      maxZ: rz + scale,
      height: ry + scale * 2,
      mesh: rockMesh
    });
  }

  // A continuous sea-facing stair climbs to a real lookout beside the tower.
  const landingX = center.x - 7.25;
  const startX = center.x - 24;
  const count = 22;
  const run = 14 / count;
  const startY = heightSampler(startX, center.z);
  const deckGround = [-10, -7.25, -4.5].flatMap(dx =>
    [-3.5, 0, 3.5].map(dz => heightSampler(center.x + dx, center.z + dz)));
  const deckY = Math.max(baseHeight + 1.25, startY + 1, ...deckGround.map(y => y + 0.2));
  let previous = startY;
  for (let i = 0; i < count; i++) {
    const x = startX + (i + 0.5) * run;
    const ground = [-run / 2, 0, run / 2].flatMap(dx =>
      [-2.1, 0, 2.1].map(dz => heightSampler(x + dx, center.z + dz)));
    // Follow the hillside where it bulges above a straight flight, then
    // distribute the remaining rise evenly to meet the deck.
    const y = Math.min(deckY, Math.max(previous + (deckY - previous) / (count - i), Math.max(...ground) + 0.07));
    addFoundation(result, x, center.z, run, 4.2, Math.min(...ground) - 0.4, y,
      i % 2 ? 0x978c7a : 0xa39988);
    previous = y;
  }
  addFoundation(result, landingX, center.z, 5.5, 7, Math.min(...deckGround) - 0.4, deckY, 0x8b7f70);
  result.lootSpawnPoints.push(new THREE.Vector3(landingX, deckY + 0.5, center.z));
  for (const sign of [-1, 1]) {
    const rail = makeWall(new THREE.Vector3(landingX, deckY, center.z + sign * 3.4), 5.5, 0.85, 0.2, 0x514c43);
    result.meshes.push(rail.mesh);
    result.raycastTargets.push(rail.mesh);
    result.obstacles.push(rail.obstacle);
    const cap = createBoxMesh(5.6, 0.12, 0.27, 0xbf4936);
    cap.position.set(landingX, deckY + 0.91, center.z + sign * 3.4);
    result.meshes.push(cap);
  }

  return result;
}

export function createSmallOutpost(center: THREE.Vector3, rng: SeededRandom, heightSampler: (x: number, z: number) => number, surfaces: BuildingSurfaces): LocationResult {
  const result: LocationResult = {
    meshes: [], obstacles: [], lootSpawnPoints: [], walkableSurfaces: [], raycastTargets: [], cameraObstacles: []
  };

  const merge = (r: LocationResult) => {
    result.meshes.push(...r.meshes);
    result.obstacles.push(...r.obstacles);
    result.lootSpawnPoints.push(...r.lootSpawnPoints);
    result.walkableSurfaces.push(...r.walkableSurfaces);
    result.raycastTargets.push(...r.raycastTargets);
    result.cameraObstacles.push(...r.cameraObstacles);
  };

  const numBuildings = rng.int(1, 2);
  
  for (let i = 0; i < numBuildings; i++) {
    const bx = center.x + (i === 0 ? -5 : 5);
    const bz = center.z + rng.range(-2, 2);
    const by = heightSampler(bx, bz);
    merge(buildBasicStructure(new THREE.Vector3(bx, by, bz), 8, 6, 4.5, 0x778877, true, surfaces, heightSampler));
  }
  
  // Low perimeter wall
  const pY = heightSampler(center.x, center.z);
  const wall1 = makeWall(new THREE.Vector3(center.x, pY + 0.5, center.z - 12), 20, 1, 0.4, 0x555555, 0);
  const wall2 = makeWall(new THREE.Vector3(center.x, pY + 0.5, center.z + 12), 20, 1, 0.4, 0x555555, 0);
  
  for (const w of [wall1, wall2]) {
    result.meshes.push(w.mesh);
    result.obstacles.push(w.obstacle);
    result.raycastTargets.push(w.mesh);
  }

  return result;
}
