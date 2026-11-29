import { readProfileText, writeProfileText } from "../../engine/profileStorage";
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { findOpenLootPoint, getFieldWeaponPoints } from './lootDistribution';
import type { GraphicsQuality } from '../../types/arcade';
import { RollingFps, TARGET_FRAME_DELTA_SECONDS } from '../../engine/fps';
import {
  ACTOR_RADIUS,
  BOT_COUNT,
  BUILD_COST,
  BUILD_GRID_SIZE,
  FIXED_TIMESTEP,
  HELP_TEXT,
  MAP_RADIUS,
  MAP_SCALE,
  MAX_WEAPON_SLOTS,
  MATERIAL_DISPLAY_NAMES,
  MATERIAL_PRIORITY,
  PATHFINDING_CELL_SIZE,
  PATHFINDING_GRID_SIZE,
  PLAYER_EYE_HEIGHT,
  RESOURCE_COLORS,
  RESOURCE_RESPAWN_COUNT,
  STORM_DAMAGE_PER_SECOND,
  STORM_PHASES,
  WEAPON_DEFINITIONS
} from './content';
import { angleLerp, clamp, clampToCircle, horizontalDistance, randomPointInCircle, SeededRandom, snap, yawToDirection } from './math';
import { GridPathfinder } from './pathfinding';
import { ObstacleSpatialIndex } from './collisionGrid';
import { getRequestedBuildPiece, getRequestedWeaponSlot } from './controls';
import type {
  ActorKind,
  BuildPiece,
  BuildPieceType,
  InventoryState,
  LootPickup,
  MaterialType,
  ObstacleBox,
  ResourceNode,
  WeaponDefinition,
  WeaponInstance
} from './types';
import { FortLiteHud } from './ui';
import {
  calculateDamageWithFalloff,
  WeaponBloomTracker,
  CombatTelemetryTracker
} from './combat';
import {
  generateBotSkillProfile,
  canPerceiveTarget,
  shouldBotRetreat,
  calculateDefensiveWallPlacement
} from './bots';
import { createBroadleafCanopy, IslandTerrain } from './terrain';
import { ISLAND_HAZE, MaterialPalette, createSkyDome, createAtmosphericFog, createIslandLighting } from './atmosphere';
import { createOperatorAppearance, createParafoil } from './operatorVisuals';
import {
  createHarborDistrict,
  createBuildingSurfaces,
  createHillSettlement,
  createLighthouseOverlook,
  createSmallOutpost,
  type LocationResult
} from './locations';
import {
  type LandingDustEffect,
  createLandingDust,
  updateLandingDust,
  disposeLandingDust,
  type BuildPlaceAnimation,
  createBuildPlaceAnimation,
  updateBuildPlaceAnimation
} from './effects';
import type { FortLiteNetworkClient } from './multiplayer/client';
import { LocalPlayerPredictor } from './multiplayer/prediction';
import { SnapshotInterpolator, type InterpolatedActor } from './multiplayer/interpolation';
import { createFortLiteNetworkCallbacks } from './multiplayer/gameNetworkCallbacks';
import type {
  BuildSnapshot,
  LootSnapshot
} from './multiplayer/protocol';
import {
  BOT_NEAR_PRIORITY_DISTANCE,
  BOT_MID_PRIORITY_DISTANCE,
  CAMERA_COLLISION_PADDING,
  CAMERA_FOV_LERP,
  CAMERA_LOOK_LERP,
  CAMERA_POSITION_LERP,
  COVER_DENSITY_MULTIPLIER,
  DEFAULT_CAMERA_FOV,
  DESERT_BIOME_THETA_START,
  DUOS_TEAM_SIZE,
  FLOOR_MATERIAL_PICKUP_AMOUNT,
  FLOOR_SIZE,
  FLOOR_THICKNESS,
  FOREST_BIOME_THETA_START,
  GRAVITY,
  HARVEST_DISTANCE,
  INTERACT_DISTANCE,
  JUMP_SPEED,
  LARGE_BUILDING_SCALE,
  MEDKIT_SPAWN_COUNT,
  PARACHUTE_CAMERA_DISTANCE,
  PARACHUTE_DURATION,
  PARACHUTE_STEER_SPEED,
  PICKAXE_STRUCTURE_DAMAGE,
  PLAYER_MOVE_SPEED,
  PLAYER_SPAWN_PROTECTION_SECONDS,
  PLAYER_SPAWN_PADDING,
  PLAYER_SPAWN_SEPARATION,
  PLAYER_SPRINT_SPEED,
  PLAYER_STARTER_LOOT_OFFSET,
  QUARTER_BIOME_THETA_LENGTH,
  RAMP_HEIGHT,
  RAMP_LENGTH,
  RAMP_WIDTH,
  REGULAR_BIOME_THETA_LENGTH,
  REGULAR_BIOME_THETA_START,
  SKYDIVE_ALTITUDE,
  STORM_START_DELAY,
  THIRD_PERSON_CAMERA_DISTANCE,
  THIRD_PERSON_CAMERA_HEIGHT,
  THIRD_PERSON_CAMERA_SHOULDER,
  WALL_HEIGHT,
  WATER_MOVE_MULTIPLIER,
  WORLD_CENTER,
  ZOOMED_CAMERA_FOV,
  BOT_MOVE_SPEED,
  BOT_SPRINT_SPEED,
  BOT_STARTER_RIFLE_AMMO,
  BOT_STARTER_STONE,
  BOT_STARTER_WOOD
} from './constants';
import { buildBoundsOverlap, getBuildBounds, getBuildFootprint, getBuildSupportHeight } from './buildPlacement';
import { createBuildGeometry, createBuildMaterial, getBuildMaterialColor } from './buildVisuals';
import type {
  Actor,
  Biome,
  BotBrain,
  FortLiteGameOptions,
  FortLiteMode,
  HarvestTarget,
  MatchState,
  ShotEffect,
  StormRuntime,
  TerrainMound,
  TimedMessage,
  WalkableSurface,
  WaterZone
} from './runtimeTypes';
import {
  AdaptiveResolutionController,
  BotSimulationScheduler,
  getFortLiteQualityProfile,
  getFortLiteRenderIntervalMs,
  getFortLiteWorldRenderBudget,
  getHudUpdateIntervalMs,
  getPreciseBotSightDistance
} from './performance';

export class FortLiteGame {
  private readonly root: HTMLDivElement;
  private readonly options: FortLiteGameOptions;
  private readonly matchMode: FortLiteMode;
  private networkClient?: FortLiteNetworkClient;
  private readonly interpolator = new SnapshotInterpolator(120);
  private readonly predictor = new LocalPlayerPredictor();
  private spectatingTargetId: string | null = null;
  private inputSeq = 0;
  private readonly shell: HTMLDivElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly hud: FortLiteHud;
  private readonly pathfinder = new GridPathfinder(PATHFINDING_GRID_SIZE, PATHFINDING_CELL_SIZE);
  private readonly collisionIndex = new ObstacleSpatialIndex();
  private readonly botSimulationScheduler = new BotSimulationScheduler<Actor>();
  private readonly lowQualityVisibleActorIds = new Set<string>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly tempVectorA = new THREE.Vector3();
  private readonly tempVectorB = new THREE.Vector3();
  private readonly tempVectorC = new THREE.Vector3();
  private readonly tempVectorD = new THREE.Vector3();
  private readonly tempVectorE = new THREE.Vector3();
  private readonly tempVectorF = new THREE.Vector3();
  private readonly tempVectorG = new THREE.Vector3();
  private readonly tempVectorH = new THREE.Vector3();
  private readonly tempVectorI = new THREE.Vector3();
  private readonly botMoveVector = new THREE.Vector3();
  private readonly botSafeVector = new THREE.Vector3();
  private readonly botAimTarget = new THREE.Vector3();
  private readonly botAimOrigin = new THREE.Vector3();
  private readonly tempPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly fpsMeter = new RollingFps();
  private resolutionController!: AdaptiveResolutionController;

  private animationFrame = 0;
  private lastFrameTime = 0;
  private accumulator = 0;
  private matchIndex = 0;
  private rng = new SeededRandom(1337);
  private state: MatchState = 'boot';
  private matchTime = 0;
  private graphicsQuality: GraphicsQuality;
  private maxShotEffects = 72;
  private maxLandingDustEffects = 8;
  private playerFootstepTimer = 0;
  private enemyFootstepTimer = 0;
  private enemyShotAudioCooldown = 0;

  private matchRoot = new THREE.Group();
  private environmentGroup = new THREE.Group();
  private lootGroup = new THREE.Group();
  private actorGroup = new THREE.Group();
  private buildGroup = new THREE.Group();
  private effectsGroup = new THREE.Group();
  private stormGroup = new THREE.Group();

  private stormWall: THREE.Mesh | null = null;
  private safeZoneRing: THREE.LineLoop | null = null;
  private safeZoneDisc: THREE.Mesh | null = null;
  private storm!: StormRuntime;

  private player!: Actor;
  private actors: Actor[] = [];
  private loot: LootPickup[] = [];
  private resourceNodes: ResourceNode[] = [];
  private buildPieces: BuildPiece[] = [];
  private shotEffects: ShotEffect[] = [];
  private staticObstacles: ObstacleBox[] = [];
  private collisionObstacles: ObstacleBox[] = [];
  private walkableSurfaces: WalkableSurface[] = [];
  private terrainMounds: TerrainMound[] = [];
  private waterZones: WaterZone[] = [];
  private lootSpawnPoints: THREE.Vector3[] = [];
  private participantSpawns: THREE.Vector3[] = [];
  private raycastTargets: THREE.Object3D[] = [];
  private cameraObstacles: THREE.Object3D[] = [];
  private islandTerrain: IslandTerrain | null = null;
  private materialPalette = new MaterialPalette();
  private skyDome: ReturnType<typeof createSkyDome> | null = null;
  private readonly sun: THREE.DirectionalLight;
  private readonly buildingSurfaces = createBuildingSurfaces();
  private landingDustEffects: LandingDustEffect[] = [];
  private buildAnimations: BuildPlaceAnimation[] = [];

  private previewMesh: THREE.Mesh | null = null;
  private selectedBuildPiece: BuildPieceType = 'wall';
  private buildRotation = 0;
  private buildMode = false;
  private buildPlacementValid = false;

  private playerBloom = new WeaponBloomTracker();
  private telemetry = new CombatTelemetryTracker();
  private bufferedWeaponSlot: number | null = null;
  private bufferedSlotTimer = 0;

  private cameraYaw = Math.PI;
  private cameraPitch = 0.06;
  private readonly cameraRigPosition = new THREE.Vector3();
  private readonly cameraLookPosition = new THREE.Vector3();
  private cameraRigInitialized = false;
  private lastFirstPersonView = false;

  private readonly viewModelRoot = new THREE.Group();
  private viewModelItem = new THREE.Group();
  private currentViewModelKey = '';
  private viewModelBobTime = 0;
  private viewModelMoveBlend = 0;
  private viewModelKick = 0;
  private readonly viewModelSway = new THREE.Vector2();
  private readonly tempMoveInput = new THREE.Vector2();
  private muzzleFlashTime = 0;

  private readonly keysDown = new Set<string>();
  private readonly justPressedKeys = new Set<string>();
  private readonly mouseDown = new Set<number>();
  private readonly justPressedMouseButtons = new Set<number>();
  private pendingLookDeltaX = 0;
  private pendingLookDeltaY = 0;
  private wheelDirection = 0;
  private wheelAccumulator = 0;
  private wheelCooldown = 0;

  private timedMessage: TimedMessage | null = null;
  private disposed = false;
  private externallyPaused = false;
  private matchResultSent = false;
  private helpVisible = false;
  private playerDamageSoundCooldown = 0;
  private lastHudRenderTime = 0;
  private simulationTick = 0;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) {
      return;
    }

    if (event.code === 'Tab' || event.code === 'KeyH') {
      event.preventDefault();
      if (!event.repeat) {
        this.helpVisible = !this.helpVisible;
        this.hud.toggleHelp(this.helpVisible);
        if (!this.helpVisible && typeof window !== 'undefined') {
          writeProfileText('fortlite_guide_dismissed', 'true');
        }
      }
      return;
    }

    if (event.code === 'Escape') {
      event.preventDefault();
      this.options.onPauseToggle?.();
      return;
    }

    const keyToken = this.getKeyboardToken(event);
    if (!this.keysDown.has(event.code)) {
      this.justPressedKeys.add(event.code);
    }
    this.keysDown.add(event.code);
    if (keyToken) {
      if (!this.keysDown.has(keyToken)) {
        this.justPressedKeys.add(keyToken);
      }
      this.keysDown.add(keyToken);
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.code);
    const keyToken = this.getKeyboardToken(event);
    if (keyToken) {
      this.keysDown.delete(keyToken);
    }
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    if (event.button === 0 && !this.externallyPaused && !this.isPointerLocked() && this.state === 'inProgress') {
      void this.renderer.domElement.requestPointerLock().catch(() => this.handlePointerLockChange());
      return;
    }

    if (!this.mouseDown.has(event.button)) {
      this.justPressedMouseButtons.add(event.button);
    }
    this.mouseDown.add(event.button);
  };

  private readonly handleMouseUp = (event: MouseEvent): void => {
    this.mouseDown.delete(event.button);
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    if (!this.isPointerLocked()) {
      return;
    }

    this.pendingLookDeltaX += event.movementX;
    this.pendingLookDeltaY += event.movementY;
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    const deltaMultiplier = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 120 : 1;
    const normalizedDelta = event.deltaY * deltaMultiplier;
    this.wheelAccumulator += normalizedDelta;
    if (this.wheelCooldown <= 0 && Math.abs(this.wheelAccumulator) >= 90) {
      this.wheelDirection = this.wheelAccumulator > 0 ? 1 : -1;
      this.wheelAccumulator = 0;
      this.wheelCooldown = 0.14;
    }
    event.preventDefault();
  };

  private readonly handleContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private readonly handleInputReset = (): void => {
    this.keysDown.clear();
    this.justPressedKeys.clear();
    this.mouseDown.clear();
    this.justPressedMouseButtons.clear();
    this.pendingLookDeltaX = 0;
    this.pendingLookDeltaY = 0;
    this.wheelDirection = 0;
    this.wheelAccumulator = 0;
    this.wheelCooldown = 0;
  };

  private readonly handlePointerLockChange = (): void => {
    if (!this.isPointerLocked()) {
      this.mouseDown.clear();
      this.justPressedMouseButtons.clear();
    }
  };

  constructor(root: HTMLDivElement, options: FortLiteGameOptions = {}) {
    this.root = root;
    this.options = options;
    this.matchMode = options.mode === 'duos' ? 'duos' : 'solo';
    this.graphicsQuality = options.graphicsQuality ?? 'low';
    this.root.innerHTML = '';

    this.shell = document.createElement('div');
    this.shell.className = 'fortlite-shell';
    this.root.append(this.shell);

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.resolutionController = new AdaptiveResolutionController(
      this.graphicsQuality,
      window.devicePixelRatio || 1,
      (ratio) => {
        this.renderer.setPixelRatio(ratio);
        this.renderer.setSize(this.root.clientWidth, this.root.clientHeight, false);
      }
    );
    this.renderer.setClearColor(ISLAND_HAZE, 1);
    this.applyRendererResolution();
    this.renderer.domElement.className = 'fortlite-canvas';
    this.shell.append(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(ISLAND_HAZE);
    this.skyDome = createSkyDome(MAP_RADIUS * 2.2);
    this.scene.add(this.skyDome);
    this.scene.fog = createAtmosphericFog(MAP_RADIUS);
    this.sun = createIslandLighting(this.scene);

    this.camera = new THREE.PerspectiveCamera(DEFAULT_CAMERA_FOV, Math.max(1, this.root.clientWidth / Math.max(1, this.root.clientHeight)), 0.05, MAP_RADIUS * 2.6);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, 9, 12);
    this.scene.add(this.camera);
    this.raycaster.layers.enableAll();

    this.viewModelRoot.position.set(0.52, -0.52, -0.88);
    this.camera.add(this.viewModelRoot);

    this.hud = new FortLiteHud(this.shell, HELP_TEXT);
    this.hud.setRestartHandler(() => this.resetMatch());
    this.hud.setSpectateHandler(() => {
      this.hud.hideEndScreen();
      this.startSpectating();
    });
    this.hud.setPauseHandlers({
      onResume: () => this.options.onPauseToggle?.(),
      onRestart: () => {
        this.options.onPauseToggle?.();
        this.resetMatch();
      },
      onToggleSound: () => {
        if (this.options.audio) {
          this.options.audio.setEnabled(!this.options.audio.enabled);
          this.hud.showPause(this.isPaused(), this.options.audio.enabled, this.graphicsQuality);
        }
      },
      onCycleQuality: () => {
        const nextQ: GraphicsQuality =
          this.graphicsQuality === 'low' ? 'medium' : this.graphicsQuality === 'medium' ? 'high' : 'low';
        this.setGraphicsQuality(nextQ);
        this.hud.showPause(this.isPaused(), this.options.audio?.enabled ?? true, this.graphicsQuality);
      },
      onLeave: () => {
        this.reportMatchResult(false);
      }
    });
    this.hud.setHelpToggleHandler((visible) => {
      this.helpVisible = visible;
      if (!visible && typeof window !== 'undefined') {
        writeProfileText('fortlite_guide_dismissed', 'true');
      }
    });

    // First-match check: show controls guide if not previously dismissed
    if (typeof window !== 'undefined' && readProfileText('fortlite_guide_dismissed') !== 'true') {
      this.helpVisible = true;
      this.hud.toggleHelp(true);
    }

    this.applyGraphicsQuality(this.graphicsQuality);

    this.installEvents();

    this.networkClient = options.networkClient;
    if (this.networkClient) {
      this.bindNetworkEvents();
    }
  }

  start(): void {
    if (this.disposed) {
      return;
    }
    this.resetMatch();
    this.lastFrameTime = performance.now();
    this.animationFrame = window.requestAnimationFrame(this.frame);
  }

  setPaused(paused: boolean): void {
    if (this.disposed || this.externallyPaused === paused) {
      return;
    }

    this.externallyPaused = paused;
    this.lastFrameTime = performance.now();
    this.hud.showPause(paused, this.options.audio?.enabled ?? true, this.graphicsQuality);

    if (paused) {
      this.options.onFpsChange?.(0);
      this.releasePointerLock();
      this.pendingLookDeltaX = 0;
      this.pendingLookDeltaY = 0;
      this.wheelDirection = 0;
      this.wheelAccumulator = 0;
      this.wheelCooldown = 0;
      this.justPressedKeys.clear();
      this.justPressedMouseButtons.clear();
    }
  }

  isPaused(): boolean {
    return this.externallyPaused;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    if (this.networkClient) {
      this.networkClient.setCallbacks({});
    }
    window.cancelAnimationFrame(this.animationFrame);
    this.removeEvents();
    this.releasePointerLock();

    if (this.viewModelItem.parent) {
      this.viewModelRoot.remove(this.viewModelItem);
    }
    this.disposeObject(this.viewModelItem);
    this.viewModelItem = new THREE.Group();
    this.options.onFpsChange?.(0);

    if (this.viewModelRoot.parent) {
      this.camera.remove(this.viewModelRoot);
    }

    this.clearMatchRoot();
    if (this.skyDome) {
      this.skyDome.geometry.dispose();
      this.skyDome.material.uniforms.cloudMap.value.dispose();
      this.skyDome.material.dispose();
      this.skyDome = null;
    }
    this.sun.shadow.dispose();
    this.buildingSurfaces.siding.dispose();
    this.buildingSurfaces.roof.dispose();
    this.materialPalette.dispose();
    this.renderer.dispose();
    this.hud.dispose();
    this.root.innerHTML = '';
    this.keysDown.clear();
    this.justPressedKeys.clear();
    this.mouseDown.clear();
    this.justPressedMouseButtons.clear();
    this.wheelAccumulator = 0;
    this.wheelCooldown = 0;
  }

  private readonly frame = (time: number): void => {
    if (this.disposed) {
      return;
    }

    if (this.lastFrameTime !== 0 && time - this.lastFrameTime < getFortLiteRenderIntervalMs(this.graphicsQuality)) {
      if (!this.disposed) {
        this.animationFrame = window.requestAnimationFrame(this.frame);
      }
      return;
    }

    if (this.externallyPaused) {
      this.lastFrameTime = time;
      this.render();
      if (!this.disposed) {
        this.animationFrame = window.requestAnimationFrame(this.frame);
      }
      return;
    }

    const deltaSeconds = Math.min(TARGET_FRAME_DELTA_SECONDS, (time - this.lastFrameTime) / 1000);
    const fps = this.fpsMeter.next(time);
    if (fps > 0) {
      this.options.onFpsChange?.(fps);
      this.resolutionController.update(fps, deltaSeconds);
    }
    this.lastFrameTime = time;
    this.accumulator += deltaSeconds;

    while (this.accumulator >= FIXED_TIMESTEP) {
      this.fixedUpdate(FIXED_TIMESTEP);
      this.accumulator -= FIXED_TIMESTEP;
      this.justPressedKeys.clear();
      this.justPressedMouseButtons.clear();
      this.wheelDirection = 0;
    }

    this.render();
    if (!this.disposed) {
      this.animationFrame = window.requestAnimationFrame(this.frame);
    }
  };

  private installEvents(): void {
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('mousedown', this.handleMouseDown);
    document.addEventListener('mouseup', this.handleMouseUp);
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    window.addEventListener('blur', this.handleInputReset);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
  }

  private removeEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('mousedown', this.handleMouseDown);
    document.removeEventListener('mouseup', this.handleMouseUp);
    document.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('blur', this.handleInputReset);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
  }

  requestPointerLock(): void {
    if (!this.externallyPaused && !this.isPointerLocked() && this.state === 'inProgress') {
      void this.renderer.domElement.requestPointerLock().catch(() => this.handlePointerLockChange());
    }
  }

  private releasePointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
  }

  private resetMatch(): void {
    this.releasePointerLock();
    this.handleInputReset();

    this.matchIndex += 1;
    const seed = this.options.matchSeed ?? ((this.options.seedBase ?? 1337) + (this.matchIndex - 1) * 4099);
    this.rng = new SeededRandom(seed);
    this.matchTime = 0;
    this.spectatingTargetId = null;
    this.inputSeq = 0;
    this.state = 'inProgress';
    this.accumulator = 0;
    this.timedMessage = null;
    this.selectedBuildPiece = 'wall';
    this.buildRotation = 0;
    this.buildMode = false;
    this.buildPlacementValid = false;
    this.cameraYaw = Math.PI;
    this.cameraPitch = 0.06;
    this.helpVisible = false;
    this.participantSpawns = [];
    this.viewModelBobTime = 0;
    this.viewModelMoveBlend = 0;
    this.viewModelKick = 0;
    this.viewModelSway.set(0, 0);
    this.muzzleFlashTime = 0;
    this.currentViewModelKey = '';
    this.matchResultSent = false;
    this.cameraRigInitialized = false;
    this.lastFirstPersonView = false;
    this.lastHudRenderTime = 0;
    this.simulationTick = 0;
    this.playerFootstepTimer = 0;
    this.enemyFootstepTimer = 0;
    this.enemyShotAudioCooldown = 0;
    this.lowQualityVisibleActorIds.clear();

    this.clearMatchRoot();

    this.environmentGroup = new THREE.Group();
    this.lootGroup = new THREE.Group();
    this.actorGroup = new THREE.Group();
    this.buildGroup = new THREE.Group();
    this.effectsGroup = new THREE.Group();
    this.stormGroup = new THREE.Group();

    this.matchRoot.add(this.environmentGroup, this.lootGroup, this.actorGroup, this.buildGroup, this.effectsGroup, this.stormGroup);
    this.scene.add(this.matchRoot);

    this.staticObstacles = [];
    this.walkableSurfaces = [];
    this.terrainMounds = [];
    this.lootSpawnPoints = [];
    this.actors = [];
    this.loot = [];
    this.resourceNodes = [];
    this.buildPieces = [];
    this.shotEffects = [];
    this.raycastTargets = [];
    this.cameraObstacles = [];
    this.collisionObstacles = [];
    this.collisionIndex.rebuild([]);
    this.waterZones = [];

    this.buildWorld();
    this.spawnParticipants();
    this.spawnLoot();
    this.initializeStorm();
    this.ensurePreviewMesh();
    this.updateLowQualityActorRenderBudget();
    this.syncViewModel(true);
    this.hud.hideEndScreen();
    this.showMessage(
      this.isDuosMode()
        ? 'FortLite Duos is live. You drop straight from the sky, the storm starts immediately, and right click or hold E snaps you into first-person aim.'
        : 'You now drop straight from the sky with a steerable parachute. The storm starts right away, so land fast, loot up, and use right click or hold E to swap from third-person into first-person aim.',
      4
    );
    this.refreshNavigation();
    this.options.onPlacementChange?.(this.calculatePlacement());
  }

  private clearMatchRoot(): void {
    if (this.previewMesh) {
      this.previewMesh = null;
    }

    if (this.islandTerrain) {
      this.islandTerrain.dispose();
      this.islandTerrain = null;
    }

    for (const dust of this.landingDustEffects) {
      disposeLandingDust(dust);
    }
    this.landingDustEffects = [];
    this.buildAnimations = [];

    if (this.matchRoot.parent) {
      this.scene.remove(this.matchRoot);
    }

    this.disposeObject(this.matchRoot);
    this.matchRoot = new THREE.Group();
  }

  private disposeObject(object: THREE.Object3D): void {
    object.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        child.geometry.dispose();
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) {
          material.dispose();
        }
      }
    });

    object.clear();
  }

  private integrateLocationResult(loc: LocationResult): void {
    for (const mesh of loc.meshes) {
      this.environmentGroup.add(mesh);
    }
    for (const obstacle of loc.obstacles) {
      this.staticObstacles.push(obstacle);
    }
    for (const lootPoint of loc.lootSpawnPoints) {
      this.lootSpawnPoints.push(lootPoint);
    }
    for (const surface of loc.walkableSurfaces) {
      this.walkableSurfaces.push(surface);
    }
    for (const target of loc.raycastTargets) {
      this.raycastTargets.push(target);
    }
    for (const cameraObs of loc.cameraObstacles) {
      this.cameraObstacles.push(cameraObs);
    }
  }

  private buildWorld(): void {
    if (this.islandTerrain) {
      this.islandTerrain.dispose();
      this.islandTerrain = null;
    }
    this.islandTerrain = new IslandTerrain(this.rng, MAP_RADIUS, this.graphicsQuality);
    this.islandTerrain.terrainMesh.userData = { kind: 'static' };
    this.environmentGroup.add(this.islandTerrain.terrainMesh);
    this.environmentGroup.add(this.islandTerrain.waterMesh);
    this.environmentGroup.add(this.islandTerrain.treeTrunks);
    this.environmentGroup.add(this.islandTerrain.treeCanopies);
    this.raycastTargets.push(this.islandTerrain.terrainMesh);
    this.cameraObstacles.push(this.islandTerrain.terrainMesh);

    const heightSampler = (x: number, z: number) => this.sampleBaseTerrainHeight(x, z);

    // Anchor Location 1: Hill Settlement (North)
    const settlementCenter = new THREE.Vector3(0, 0, -MAP_RADIUS * 0.5);
    const settlement = createHillSettlement(settlementCenter, this.rng, heightSampler, this.buildingSurfaces);
    this.integrateLocationResult(settlement);

    // Anchor Location 2: Lighthouse Overlook (West cliff)
    const lighthouseCenter = new THREE.Vector3(-MAP_RADIUS * 0.6, 0, 0);
    const lighthouse = createLighthouseOverlook(lighthouseCenter, this.rng, heightSampler, this.buildingSurfaces);
    this.integrateLocationResult(lighthouse);

    // Anchor Location 3: Harbor District (Southeast coast)
    const harborCenter = new THREE.Vector3(MAP_RADIUS * 0.5, 0, MAP_RADIUS * 0.5);
    const harbor = createHarborDistrict(harborCenter, this.rng, heightSampler, this.buildingSurfaces);
    this.integrateLocationResult(harbor);

    // Outposts between anchor locations
    const outpostPositions = [
      new THREE.Vector3(-MAP_RADIUS * 0.28, 0, -MAP_RADIUS * 0.25),
      new THREE.Vector3(MAP_RADIUS * 0.22, 0, -MAP_RADIUS * 0.28),
      new THREE.Vector3(-MAP_RADIUS * 0.35, 0, MAP_RADIUS * 0.28),
      new THREE.Vector3(MAP_RADIUS * 0.12, 0, MAP_RADIUS * 0.25),
      new THREE.Vector3(-MAP_RADIUS * 0.15, 0, MAP_RADIUS * 0.38),
      new THREE.Vector3(MAP_RADIUS * 0.38, 0, -MAP_RADIUS * 0.1),
    ];
    for (const outpostPos of outpostPositions) {
      const outpost = createSmallOutpost(outpostPos, this.rng, heightSampler, this.buildingSurfaces);
      this.integrateLocationResult(outpost);
    }

    // Roads connecting locations
    const roads = [
      { start: new THREE.Vector3(0, 0, 0), end: settlementCenter, width: 8, color: 0x7b6549 },
      { start: new THREE.Vector3(0, 0, 0), end: lighthouseCenter, width: 8, color: 0x735f46 },
      { start: new THREE.Vector3(0, 0, 0), end: harborCenter, width: 9, color: 0x6d5b43 },
      { start: settlementCenter, end: new THREE.Vector3(-MAP_RADIUS * 0.28, 0, -MAP_RADIUS * 0.25), width: 7, color: 0x74644c },
      { start: lighthouseCenter, end: new THREE.Vector3(-MAP_RADIUS * 0.35, 0, MAP_RADIUS * 0.28), width: 7, color: 0x705d42 },
      { start: harborCenter, end: new THREE.Vector3(MAP_RADIUS * 0.12, 0, MAP_RADIUS * 0.25), width: 7, color: 0x6d6047 },
    ];
    for (const road of roads) {
      this.addRoad(road.start, road.end, road.width, road.color);
    }

    this.createCentralArena();

    // Natural rock clusters for cover
    this.createRockCluster(new THREE.Vector3(-356, 0, -146), 6, 24);
    this.createRockCluster(new THREE.Vector3(382, 0, -126), 5, 20);
    this.createRockCluster(new THREE.Vector3(-398, 0, 102), 5, 22);
    this.createRockCluster(new THREE.Vector3(354, 0, 286), 6, 26);
    this.createRockCluster(new THREE.Vector3(-212, 0, 338), 5, 18);
    this.createRockCluster(new THREE.Vector3(104, 0, -412), 6, 22);
    this.createRockCluster(new THREE.Vector3(-82, 0, -468), 7, 28);
    this.createRockCluster(new THREE.Vector3(468, 0, 114), 5, 18);

    // Scattered cover obstacles
    const randomObstacleCount = this.getAdjustedCoverCount(18 * MAP_SCALE, 18);
    for (let i = 0; i < randomObstacleCount; i += 1) {
      const point = this.findFreePoint(MAP_RADIUS - 28, 6);
      const size = new THREE.Vector2(this.rng.range(2.4, 5.8), this.rng.range(2.4, 5.8));
      const height = this.rng.range(1.8, 3.8);
      if (this.rng.next() > 0.45) {
        this.addStaticObstacle(point, size, height, 0x6f7a80, false);
      } else {
        this.addRockObstacle(point, size, height);
      }
    }

    this.spawnResourceNodes();
    this.renderer.shadowMap.needsUpdate = true;
  }

  private createCompound(
    center: THREE.Vector3,
    color: number,
    boxes: Array<{ offset: THREE.Vector3; size: THREE.Vector2; height: number }>
  ): void {
    for (const box of boxes) {
      const position = center.clone().add(box.offset);
      this.createStructureShell(position, box.size, box.height, color, true);
      this.addCompoundDecor(position, box.size, box.height, color);
    }

    const fencePoints = [
      center.clone().add(new THREE.Vector3(-18, 0, -14)),
      center.clone().add(new THREE.Vector3(18, 0, -14)),
      center.clone().add(new THREE.Vector3(-18, 0, 14)),
      center.clone().add(new THREE.Vector3(18, 0, 14))
    ];

    for (const point of fencePoints) {
      this.addStaticObstacle(point, new THREE.Vector2(3, 7), 2.4, 0x6b7078, false);
      this.lootSpawnPoints.push(point.clone().add(new THREE.Vector3(0, 0, 4)));
    }

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.75, 4.8, 10),
      new THREE.MeshStandardMaterial({ color: 0x394552, roughness: 0.7, metalness: 0.3 })
    );
    beacon.position.set(center.x, 2.4, center.z);
    this.environmentGroup.add(beacon);

    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.6, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xffcc7d, emissive: 0xffa94d, emissiveIntensity: 0.5, roughness: 0.35 })
    );
    lamp.position.set(center.x, 4.95, center.z);
    this.environmentGroup.add(lamp);
  }

  private addRaisedStaticObstacle(
    position: THREE.Vector3,
    size: THREE.Vector3,
    color: number,
    walkable: boolean,
    roughness = 0.9,
    metalness = 0.05
  ): ObstacleBox {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size.x, size.y, size.z),
      new THREE.MeshStandardMaterial({ color, roughness, metalness })
    );
    mesh.position.copy(position);
    this.environmentGroup.add(mesh);
    this.tagTarget(mesh, 'static', null);

    const obstacle: ObstacleBox = {
      minX: position.x - size.x * 0.5,
      maxX: position.x + size.x * 0.5,
      minZ: position.z - size.z * 0.5,
      maxZ: position.z + size.z * 0.5,
      height: position.y + size.y * 0.5,
      mesh
    };

    this.staticObstacles.push(obstacle);
    this.raycastTargets.push(mesh);
    this.cameraObstacles.push(mesh);

    if (walkable) {
      const top = obstacle.height;
      const bottom = position.y - size.y * 0.5;
      this.walkableSurfaces.push({
        minX: obstacle.minX,
        maxX: obstacle.maxX,
        minZ: obstacle.minZ,
        maxZ: obstacle.maxZ,
        height: top,
        minApproachY: bottom - Math.max(0.7, size.y * 0.85)
      });
    }

    return obstacle;
  }

  private addStaticObstacle(position: THREE.Vector3, size: THREE.Vector2, height: number, color: number, addLootSpots: boolean): void {
    const terrainY = this.sampleBaseTerrainHeight(position.x, position.z);
    this.addRaisedStaticObstacle(
      new THREE.Vector3(position.x, terrainY + height * 0.5, position.z),
      new THREE.Vector3(size.x, height, size.y),
      color,
      false
    );

    if (!addLootSpots) {
      return;
    }

    const offsets = [
      new THREE.Vector3(size.x * 0.6, 0, size.y * 0.6),
      new THREE.Vector3(-size.x * 0.6, 0, size.y * 0.6),
      new THREE.Vector3(size.x * 0.6, 0, -size.y * 0.6),
      new THREE.Vector3(-size.x * 0.6, 0, -size.y * 0.6)
    ];

    for (const offset of offsets) {
      const point = position.clone().add(offset);
      if (point.length() < MAP_RADIUS - 8) {
        this.lootSpawnPoints.push(point);
      }
    }
  }

  private addGroundDisc(radius: number, color: number, y: number, opacity: number): void {
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 72),
      this.createGroundOverlayMaterial(color, opacity)
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = y;
    disc.renderOrder = 1;
    this.environmentGroup.add(disc);
  }

  private addGroundSector(
    radius: number,
    color: number,
    y: number,
    opacity: number,
    thetaStart: number,
    thetaLength: number
  ): void {
    const sector = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 96, thetaStart, thetaLength),
      this.createGroundOverlayMaterial(color, opacity, true)
    );
    sector.rotation.x = -Math.PI / 2;
    sector.position.y = y;
    sector.renderOrder = 1;
    this.environmentGroup.add(sector);
  }

  private getBiomeAtPosition(position: THREE.Vector3): Biome {
    const angle = (Math.atan2(position.z, position.x) + Math.PI * 2) % (Math.PI * 2);
    if (angle >= DESERT_BIOME_THETA_START && angle < DESERT_BIOME_THETA_START + QUARTER_BIOME_THETA_LENGTH) {
      return 'desert';
    }

    if (angle >= FOREST_BIOME_THETA_START && angle < FOREST_BIOME_THETA_START + QUARTER_BIOME_THETA_LENGTH) {
      return 'forest';
    }

    return 'regular';
  }

  private randomPointInBiome(biome: Biome, minRadius: number, maxRadius: number): THREE.Vector3 {
    let thetaStart = REGULAR_BIOME_THETA_START;
    let thetaLength = REGULAR_BIOME_THETA_LENGTH;
    if (biome === 'forest') {
      thetaStart = FOREST_BIOME_THETA_START;
      thetaLength = QUARTER_BIOME_THETA_LENGTH;
    } else if (biome === 'desert') {
      thetaStart = DESERT_BIOME_THETA_START;
      thetaLength = QUARTER_BIOME_THETA_LENGTH;
    }

    const angle = thetaStart + (this.rng.next() * thetaLength);
    const radius = Math.sqrt(this.rng.range(minRadius * minRadius, maxRadius * maxRadius));
    return new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
  }

  private findBiomeFreePoint(biome: Biome, minRadius: number, maxRadius: number, padding: number): THREE.Vector3 {
    for (let attempt = 0; attempt < 140; attempt += 1) {
      const point = this.randomPointInBiome(biome, minRadius, maxRadius);
      if (this.isPointClear(point, padding)) {
        return point;
      }
    }

    return this.findFreePoint(maxRadius, padding);
  }

  private scatterBiomeTerrainPatches(
    biome: Biome,
    count: number,
    colors: number[],
    minRadius: number,
    maxRadius: number
  ): void {
    for (let i = 0; i < count; i += 1) {
      const point = this.randomPointInBiome(biome, minRadius, maxRadius);
      if (this.isPointInWater(point, 12)) {
        continue;
      }

      this.addTerrainPatch(
        point,
        this.rng.range(18, 42),
        this.rng.range(16, 38),
        this.rng.pick(colors),
        this.rng.range(0.22, 0.48),
        this.rng.range(-Math.PI, Math.PI)
      );
    }
  }

  private addTerrainPatch(
    position: THREE.Vector3,
    radiusX: number,
    radiusZ: number,
    color: number,
    opacity: number,
    rotation: number
  ): void {
    const patch = new THREE.Mesh(
      new THREE.CircleGeometry(1, 56),
      this.createGroundOverlayMaterial(color, opacity)
    );
    patch.rotation.set(-Math.PI / 2, 0, rotation);
    patch.position.set(position.x, 0.01, position.z);
    patch.scale.set(radiusX, radiusZ, 1);
    patch.renderOrder = 2;
    this.environmentGroup.add(patch);
  }

  private createGroundOverlayMaterial(color: number, opacity: number, doubleSided = false): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 1,
      transparent: opacity < 1,
      opacity,
      side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4
    });
  }

  private addCloudLayer(): void {
    const cloudCount = this.graphicsQuality === 'low' ? 3 + MAP_SCALE : this.graphicsQuality === 'medium' ? 4 + MAP_SCALE : 6 + MAP_SCALE;
    const puffSegments = this.graphicsQuality === 'low' ? 4 : this.graphicsQuality === 'medium' ? 4 : 5;
    const minPuffs = this.graphicsQuality === 'low' ? 1 : 2;
    const maxPuffs = this.graphicsQuality === 'low' ? 3 : this.graphicsQuality === 'medium' ? 2 : 3;

    for (let index = 0; index < cloudCount; index += 1) {
      const anchor = randomPointInCircle(this.rng, MAP_RADIUS + 140);
      const altitude = this.rng.range(48, 88);
      const cloud = new THREE.Group();
      const puffCount = this.rng.int(minPuffs, maxPuffs);

      for (let puffIndex = 0; puffIndex < puffCount; puffIndex += 1) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(this.rng.range(2.2, 4.8), puffSegments, puffSegments),
          new THREE.MeshStandardMaterial({
            color: this.rng.pick([0xffffff, 0xf4fbff, 0xfff4e1]),
            roughness: 0.86,
            metalness: 0.02,
            transparent: true,
            opacity: this.rng.range(0.7, 0.9)
          })
        );
        puff.position.set(
          this.rng.range(-5.6, 5.6),
          this.rng.range(-0.9, 0.9),
          this.rng.range(-3.8, 3.8)
        );
        puff.scale.y *= this.rng.range(0.55, 0.88);
        cloud.add(puff);
      }

      cloud.position.set(anchor.x, altitude, anchor.z);
      cloud.rotation.y = this.rng.range(0, Math.PI * 2);
      this.environmentGroup.add(cloud);
    }
  }

  private addWaterZone(position: THREE.Vector3, radiusX: number, radiusZ: number, rotation: number): void {
    this.addTerrainPatch(position, radiusX * 1.18, radiusZ * 1.18, 0x5f7a52, 0.28, rotation);

    const water = new THREE.Mesh(
      new THREE.CircleGeometry(1, 64),
      new THREE.MeshStandardMaterial({
        color: 0x2b6d90,
        emissive: 0x16394e,
        emissiveIntensity: 0.35,
        roughness: 0.2,
        metalness: 0.08,
        transparent: true,
        opacity: 0.82
      })
    );
    water.rotation.set(-Math.PI / 2, 0, rotation);
    water.position.set(position.x, 0, position.z);
    water.scale.set(radiusX, radiusZ, 1);
    this.environmentGroup.add(water);

    const shoreline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(this.makeCirclePoints(1, 64)),
      new THREE.LineBasicMaterial({ color: 0xbde8ff, transparent: true, opacity: 0.42 })
    );
    shoreline.rotation.set(-Math.PI / 2, 0, rotation);
    shoreline.position.set(position.x, 0.05, position.z);
    shoreline.scale.set(radiusX, radiusZ, 1);
    this.environmentGroup.add(shoreline);

    this.waterZones.push({
      center: position.clone(),
      radiusX,
      radiusZ,
      rotation,
      moveMultiplier: WATER_MOVE_MULTIPLIER
    });
  }

  private addRoad(start: THREE.Vector3, end: THREE.Vector3, width: number, color: number): void {
    const delta = end.clone().sub(start);
    const length = Math.max(2, Math.hypot(delta.x, delta.z));
    const midpoint = start.clone().add(end).multiplyScalar(0.5);
    const geometry = new THREE.PlaneGeometry(width, length, 4, Math.ceil(length / 4));
    geometry.rotateX(-Math.PI / 2);
    geometry.rotateY(Math.atan2(delta.x, delta.z));
    const positions = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i) + midpoint.x;
      const z = positions.getZ(i) + midpoint.z;
      const edge = Math.abs(uv.getX(i) * 2 - 1);
      const track = 0.90 - Math.pow(Math.sin(edge * Math.PI), 6) * 0.21;
      colors.set([track, track, track], i * 3);
      // Gameplay clamps low terrain to sea level. Follow the actual seabed
      // here so the opaque water naturally hides submerged road sections.
      const height = this.islandTerrain?.sampleHeight(x, z) ?? this.sampleBaseTerrainHeight(x, z);
      positions.setXYZ(i, x, height + 0.10, z);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const road = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
      color,
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -1
    }));
    road.receiveShadow = true;
    this.environmentGroup.add(road);
  }

  private createStructureShell(position: THREE.Vector3, size: THREE.Vector2, height: number, color: number, addLootSpots: boolean): void {
    const wallThickness = 0.4;
    const doorwayWidthX = clamp(size.x * 0.42, 6, 16);
    const doorwayWidthZ = clamp(size.y * 0.42, 6, 16);
    const roofThickness = 0.3;
    const floorThickness = 0.24;
    const roofColor = new THREE.Color(color).offsetHSL(0, 0.04, 0.08).getHex();
    const sideWidth = Math.max(0.7, (size.x - doorwayWidthX) * 0.5);
    const sideDepth = Math.max(0.7, (size.y - doorwayWidthZ) * 0.5);

    const wallSegments: Array<{ center: THREE.Vector3; size: THREE.Vector2 }> = [
      {
        center: new THREE.Vector3(position.x - (doorwayWidthX * 0.5 + sideWidth * 0.5), 0, position.z - size.y * 0.5),
        size: new THREE.Vector2(sideWidth, wallThickness)
      },
      {
        center: new THREE.Vector3(position.x + (doorwayWidthX * 0.5 + sideWidth * 0.5), 0, position.z - size.y * 0.5),
        size: new THREE.Vector2(sideWidth, wallThickness)
      },
      {
        center: new THREE.Vector3(position.x - (doorwayWidthX * 0.5 + sideWidth * 0.5), 0, position.z + size.y * 0.5),
        size: new THREE.Vector2(sideWidth, wallThickness)
      },
      {
        center: new THREE.Vector3(position.x + (doorwayWidthX * 0.5 + sideWidth * 0.5), 0, position.z + size.y * 0.5),
        size: new THREE.Vector2(sideWidth, wallThickness)
      },
      {
        center: new THREE.Vector3(position.x - size.x * 0.5, 0, position.z - (doorwayWidthZ * 0.5 + sideDepth * 0.5)),
        size: new THREE.Vector2(wallThickness, sideDepth)
      },
      {
        center: new THREE.Vector3(position.x - size.x * 0.5, 0, position.z + (doorwayWidthZ * 0.5 + sideDepth * 0.5)),
        size: new THREE.Vector2(wallThickness, sideDepth)
      },
      {
        center: new THREE.Vector3(position.x + size.x * 0.5, 0, position.z - (doorwayWidthZ * 0.5 + sideDepth * 0.5)),
        size: new THREE.Vector2(wallThickness, sideDepth)
      },
      {
        center: new THREE.Vector3(position.x + size.x * 0.5, 0, position.z + (doorwayWidthZ * 0.5 + sideDepth * 0.5)),
        size: new THREE.Vector2(wallThickness, sideDepth)
      }
    ];

    for (const segment of wallSegments) {
      this.addStaticObstacle(segment.center, segment.size, height, color, false);
    }

    const floor = this.addRaisedStaticObstacle(
      new THREE.Vector3(position.x, this.sampleBaseTerrainHeight(position.x, position.z) + floorThickness * 0.5, position.z),
      new THREE.Vector3(size.x * 0.96, floorThickness, size.y * 0.96),
      new THREE.Color(color).offsetHSL(0, -0.02, -0.04).getHex(),
      true,
      0.9,
      0.02
    );
    this.lootSpawnPoints.push(
      new THREE.Vector3(position.x, floor.height, position.z)
    );

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(size.x * 1.04, roofThickness, size.y * 1.04),
      new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.78, metalness: 0.04 })
    );
    roof.position.set(position.x, height + roofThickness * 0.5, position.z);
    this.environmentGroup.add(roof);
    this.tagTarget(roof, 'static', null);
    this.raycastTargets.push(roof);
    this.cameraObstacles.push(roof);
    this.walkableSurfaces.push({
      minX: position.x - size.x * 0.52,
      maxX: position.x + size.x * 0.52,
      minZ: position.z - size.y * 0.52,
      maxZ: position.z + size.y * 0.52,
      height: roof.position.y + roofThickness * 0.5,
      minApproachY: height - 1.1
    });

    if (!addLootSpots) {
      return;
    }

    const lootOffsets = [
      new THREE.Vector3(size.x * 0.22, 0, size.y * 0.22),
      new THREE.Vector3(-size.x * 0.22, 0, size.y * 0.22),
      new THREE.Vector3(size.x * 0.22, 0, -size.y * 0.22),
      new THREE.Vector3(-size.x * 0.22, 0, -size.y * 0.22)
    ];

    for (const offset of lootOffsets) {
      const point = position.clone().add(offset);
      if (point.length() < MAP_RADIUS - 8) {
        this.lootSpawnPoints.push(point);
      }
    }
  }

  private addStairFlight(
    start: THREE.Vector3,
    width: number,
    stepCount: number,
    stepHeight: number,
    stepDepth: number,
    yaw: number,
    color: number
  ): THREE.Vector3 {
    const direction = yawToDirection(yaw);
    for (let step = 0; step < stepCount; step += 1) {
      const center = start.clone().addScaledVector(direction, (step + 0.5) * stepDepth);
      center.y += stepHeight * (step + 0.5);
      this.addRaisedStaticObstacle(
        center,
        new THREE.Vector3(width, stepHeight, stepDepth),
        color,
        true,
        0.78,
        0.08
      );
    }

    return start.clone().addScaledVector(direction, stepDepth * stepCount).add(new THREE.Vector3(0, stepHeight * stepCount, 0));
  }

  private createTallStructure(center: THREE.Vector3, baseColor: number, accentColor: number, towerHeight: number): void {
    const footprint = new THREE.Vector2(this.rng.range(12.4, 15.8) * LARGE_BUILDING_SCALE, this.rng.range(12.2, 15.4) * LARGE_BUILDING_SCALE);
    const annexSize = new THREE.Vector2(this.rng.range(8.2, 10.4) * LARGE_BUILDING_SCALE, this.rng.range(7.4, 9.4) * LARGE_BUILDING_SCALE);
    const annexOffset = new THREE.Vector3(footprint.x * 0.7, 0, -footprint.y * 0.55);
    const floorCount = Math.max(2, Math.round(towerHeight / 5));
    const levelHeight = Math.max(4, (towerHeight - 1.6) / floorCount);
    const floorThickness = 0.32;
    const platformWidth = footprint.x * 0.48;
    const platformDepth = footprint.y * 0.78;
    const platformOffsetX = footprint.x * 0.21;
    const stairWidth = Math.max(3.8, footprint.x * 0.24);
    const stairHeight = 0.42;
    const stairDepth = 1.08;
    const stairCount = Math.max(7, Math.ceil(levelHeight / stairHeight));
    const platformColor = new THREE.Color(baseColor).offsetHSL(0.01, 0.05, 0.12).getHex();
    const stairColor = new THREE.Color(accentColor).offsetHSL(0, 0.02, -0.08).getHex();
    this.addTerrainPatch(center, footprint.x * 1.6, footprint.y * 1.5, new THREE.Color(baseColor).offsetHSL(0, 0.02, -0.08).getHex(), 0.22, 0);

    this.createStructureShell(center, footprint, towerHeight, baseColor, true);
    this.addCompoundDecor(center, footprint, towerHeight, baseColor);

    const annexPosition = center.clone().add(annexOffset);
    this.createStructureShell(annexPosition, annexSize, towerHeight * 0.48, new THREE.Color(baseColor).offsetHSL(0.01, 0.04, 0.06).getHex(), true);
    this.addCompoundDecor(annexPosition, annexSize, towerHeight * 0.48, accentColor);

    for (let level = 0; level < floorCount - 1; level += 1) {
      const leftSide = level % 2 === 0;
      const platformCenter = new THREE.Vector3(
        center.x + (leftSide ? -platformOffsetX : platformOffsetX),
        (level + 1) * levelHeight,
        center.z
      );

      this.addRaisedStaticObstacle(
        new THREE.Vector3(platformCenter.x, platformCenter.y + floorThickness * 0.5, platformCenter.z),
        new THREE.Vector3(platformWidth, floorThickness, platformDepth),
        platformColor,
        true,
        0.74,
        0.08
      );
      this.lootSpawnPoints.push(
        platformCenter.clone().add(new THREE.Vector3(0, floorThickness * 0.5, leftSide ? platformDepth * 0.18 : -platformDepth * 0.18))
      );

      const stairStart = new THREE.Vector3(
        center.x + (leftSide ? -platformOffsetX : platformOffsetX),
        level * levelHeight,
        center.z + (leftSide ? -footprint.y * 0.46 : footprint.y * 0.46)
      );
      this.addStairFlight(stairStart, stairWidth, stairCount, stairHeight, stairDepth, leftSide ? 0 : Math.PI, stairColor);
    }

    const roofSideLeft = (floorCount - 1) % 2 === 0;
    const roofStairStart = new THREE.Vector3(
      center.x + (roofSideLeft ? -platformOffsetX : platformOffsetX),
      (floorCount - 1) * levelHeight,
      center.z + (roofSideLeft ? -footprint.y * 0.46 : footprint.y * 0.46)
    );
    this.addStairFlight(
      roofStairStart,
      stairWidth,
      Math.max(4, Math.ceil((towerHeight - ((floorCount - 1) * levelHeight) - 0.9) / stairHeight)),
      stairHeight,
      stairDepth,
      roofSideLeft ? 0 : Math.PI,
      stairColor
    );

    const roofDeckCenter = new THREE.Vector3(center.x, towerHeight - 0.82, center.z);
    this.addRaisedStaticObstacle(
      new THREE.Vector3(roofDeckCenter.x, roofDeckCenter.y + floorThickness * 0.5, roofDeckCenter.z),
      new THREE.Vector3(footprint.x * 0.54, floorThickness, footprint.y * 0.54),
      accentColor,
      true,
      0.66,
      0.16
    );
    this.lootSpawnPoints.push(roofDeckCenter.clone().add(new THREE.Vector3(0, floorThickness * 0.5, 0)));

    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(footprint.x * 1.12, 0.45, footprint.y * 1.12),
      new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.58, metalness: 0.16 })
    );
    crown.position.set(center.x, towerHeight + 0.55, center.z);
    this.environmentGroup.add(crown);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, towerHeight * 0.26, 10),
      new THREE.MeshStandardMaterial({ color: 0x394552, roughness: 0.55, metalness: 0.45 })
    );
    mast.position.set(center.x, towerHeight + 1.5 + (towerHeight * 0.13), center.z);
    this.environmentGroup.add(mast);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xffd385, emissive: 0xffb251, emissiveIntensity: 0.65, roughness: 0.3 })
    );
    beacon.position.set(center.x, towerHeight + 3.2, center.z);
    this.environmentGroup.add(beacon);

    const windowMaterial = new THREE.MeshStandardMaterial({
      color: 0xeef7ff,
      emissive: 0x92b9d5,
      emissiveIntensity: 0.16,
      roughness: 0.35,
      metalness: 0.08
    });
    const windowHeights = [towerHeight * 0.28, towerHeight * 0.46, towerHeight * 0.64];
    for (const bandHeight of windowHeights) {
      const frontBand = new THREE.Mesh(new THREE.BoxGeometry(footprint.x * 0.72, 0.28, 0.16), windowMaterial);
      frontBand.position.set(center.x, bandHeight, center.z + (footprint.y * 0.51));
      this.environmentGroup.add(frontBand);

      const sideBand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, footprint.y * 0.62), windowMaterial);
      sideBand.position.set(center.x - (footprint.x * 0.51), bandHeight + 0.34, center.z);
      this.environmentGroup.add(sideBand);
    }
  }

  private createMegaStructure(center: THREE.Vector3, baseColor: number, accentColor: number, floorCount: number): void {
    const footprint = new THREE.Vector2(this.rng.range(18.5, 23) * LARGE_BUILDING_SCALE, this.rng.range(17.5, 22) * LARGE_BUILDING_SCALE);
    const annexSize = new THREE.Vector2(this.rng.range(10.5, 13) * LARGE_BUILDING_SCALE, this.rng.range(10, 12.6) * LARGE_BUILDING_SCALE);
    const levelHeight = 3.8;
    const towerHeight = floorCount * levelHeight + 2.2;
    const floorThickness = 0.28;
    const platformWidth = footprint.x * 0.44;
    const platformDepth = footprint.y * 0.72;
    const platformOffsetX = footprint.x * 0.23;
    const stairWidth = Math.max(4.8, footprint.x * 0.24);
    const stairHeight = 0.46;
    const stairDepth = 1.08;
    const stairCount = Math.max(7, Math.ceil(levelHeight / stairHeight));
    const darkerBase = new THREE.Color(baseColor).offsetHSL(0, 0.04, -0.1).getHex();
    const platformColor = new THREE.Color(baseColor).offsetHSL(0.01, 0.05, 0.12).getHex();
    const stairColor = new THREE.Color(accentColor).offsetHSL(0, 0.02, -0.08).getHex();
    const annexPosition = center.clone().add(new THREE.Vector3((footprint.x * 0.5) + (annexSize.x * 0.42), 0, footprint.y * 0.14));

    this.addTerrainPatch(center, footprint.x * 1.78, footprint.y * 1.64, darkerBase, 0.24, this.rng.range(-0.16, 0.16));
    this.createStructureShell(center, footprint, towerHeight, baseColor, true);
    this.addCompoundDecor(center, footprint, towerHeight, accentColor);
    this.createStructureShell(annexPosition, annexSize, towerHeight * 0.58, new THREE.Color(baseColor).offsetHSL(0.02, 0.06, 0.08).getHex(), true);
    this.addCompoundDecor(annexPosition, annexSize, towerHeight * 0.58, accentColor);

    for (let level = 0; level < floorCount - 1; level += 1) {
      const leftSide = level % 2 === 0;
      const platformCenter = new THREE.Vector3(
        center.x + (leftSide ? -platformOffsetX : platformOffsetX),
        (level + 1) * levelHeight,
        center.z
      );

      this.addRaisedStaticObstacle(
        new THREE.Vector3(platformCenter.x, platformCenter.y + floorThickness * 0.5, platformCenter.z),
        new THREE.Vector3(platformWidth, floorThickness, platformDepth),
        platformColor,
        true,
        0.72,
        0.08
      );
      this.lootSpawnPoints.push(
        platformCenter.clone().add(new THREE.Vector3(0, floorThickness * 0.5, leftSide ? platformDepth * 0.18 : -platformDepth * 0.18))
      );

      const stairStart = new THREE.Vector3(
        center.x + (leftSide ? -platformOffsetX : platformOffsetX),
        level * levelHeight,
        center.z + (leftSide ? -footprint.y * 0.46 : footprint.y * 0.46)
      );
      this.addStairFlight(stairStart, stairWidth, stairCount, stairHeight, stairDepth, leftSide ? 0 : Math.PI, stairColor);
    }

    const roofSideLeft = (floorCount - 1) % 2 === 0;
    const roofStairStart = new THREE.Vector3(
      center.x + (roofSideLeft ? -platformOffsetX : platformOffsetX),
      (floorCount - 1) * levelHeight,
      center.z + (roofSideLeft ? -footprint.y * 0.46 : footprint.y * 0.46)
    );
    this.addStairFlight(
      roofStairStart,
      stairWidth,
      Math.max(4, Math.ceil((towerHeight - ((floorCount - 1) * levelHeight) - 0.9) / stairHeight)),
      stairHeight,
      stairDepth,
      roofSideLeft ? 0 : Math.PI,
      stairColor
    );

    const roofDeckCenter = new THREE.Vector3(center.x, towerHeight - 0.85, center.z);
    this.addRaisedStaticObstacle(
      new THREE.Vector3(roofDeckCenter.x, roofDeckCenter.y + floorThickness * 0.5, roofDeckCenter.z),
      new THREE.Vector3(footprint.x * 0.5, floorThickness, footprint.y * 0.5),
      accentColor,
      true,
      0.64,
      0.16
    );
    this.lootSpawnPoints.push(roofDeckCenter.clone().add(new THREE.Vector3(0, floorThickness * 0.5, 0)));

    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(footprint.x * 1.12, 0.45, footprint.y * 1.12),
      new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.54, metalness: 0.2 })
    );
    crown.position.set(center.x, towerHeight + 0.55, center.z);
    this.environmentGroup.add(crown);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.34, towerHeight * 0.34, 10),
      new THREE.MeshStandardMaterial({ color: 0x394552, roughness: 0.46, metalness: 0.52 })
    );
    mast.position.set(center.x, towerHeight + 1.2 + (towerHeight * 0.17), center.z);
    this.environmentGroup.add(mast);

    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.82, 0),
      new THREE.MeshStandardMaterial({ color: 0xffd385, emissive: 0xffb251, emissiveIntensity: 0.72, roughness: 0.24 })
    );
    beacon.position.set(center.x, towerHeight + 3.9, center.z);
    this.environmentGroup.add(beacon);

    const windowMaterial = new THREE.MeshStandardMaterial({
      color: 0xeef7ff,
      emissive: 0x92b9d5,
      emissiveIntensity: 0.22,
      roughness: 0.32,
      metalness: 0.12
    });
    for (let level = 1; level <= floorCount; level += 1) {
      const bandHeight = level * levelHeight - 0.85;
      const frontBand = new THREE.Mesh(new THREE.BoxGeometry(footprint.x * 0.78, 0.3, 0.16), windowMaterial);
      frontBand.position.set(center.x, bandHeight, center.z + (footprint.y * 0.51));
      this.environmentGroup.add(frontBand);

      const backBand = new THREE.Mesh(new THREE.BoxGeometry(footprint.x * 0.62, 0.28, 0.16), windowMaterial);
      backBand.position.set(center.x, bandHeight + 0.24, center.z - (footprint.y * 0.51));
      this.environmentGroup.add(backBand);

      const sideBand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, footprint.y * 0.68), windowMaterial);
      sideBand.position.set(center.x - (footprint.x * 0.51), bandHeight + 0.36, center.z);
      this.environmentGroup.add(sideBand);
    }
  }

  private createCityDistrict(center: THREE.Vector3, baseColor: number, accentColor: number, density: number): void {
    const districtRadius = (24 + density * 6) * 1.85;
    const streetColor = new THREE.Color(baseColor).offsetHSL(0, -0.04, -0.2).getHex();
    const plazaColor = new THREE.Color(baseColor).offsetHSL(0, -0.02, -0.12).getHex();
    this.addTerrainPatch(center, districtRadius * 1.28, districtRadius * 1.1, plazaColor, 0.26, this.rng.range(-0.08, 0.08));
    this.addRoad(
      center.clone().add(new THREE.Vector3(-districtRadius, 0, 0)),
      center.clone().add(new THREE.Vector3(districtRadius, 0, 0)),
      12,
      streetColor
    );
    this.addRoad(
      center.clone().add(new THREE.Vector3(0, 0, -districtRadius)),
      center.clone().add(new THREE.Vector3(0, 0, districtRadius)),
      12,
      streetColor
    );
    this.addRoad(
      center.clone().add(new THREE.Vector3(-districtRadius * 0.84, 0, -districtRadius * 0.84)),
      center.clone().add(new THREE.Vector3(districtRadius * 0.84, 0, districtRadius * 0.84)),
      7.8,
      streetColor
    );
    this.addRoad(
      center.clone().add(new THREE.Vector3(districtRadius * 0.84, 0, -districtRadius * 0.84)),
      center.clone().add(new THREE.Vector3(-districtRadius * 0.84, 0, districtRadius * 0.84)),
      7.8,
      streetColor
    );

    const blockOffsets = [
      new THREE.Vector3(-districtRadius * 0.46, 0, -districtRadius * 0.34),
      new THREE.Vector3(districtRadius * 0.42, 0, -districtRadius * 0.36),
      new THREE.Vector3(-districtRadius * 0.48, 0, districtRadius * 0.38),
      new THREE.Vector3(districtRadius * 0.4, 0, districtRadius * 0.34),
      new THREE.Vector3(0, 0, districtRadius * 0.02)
    ];

    blockOffsets.forEach((offset, index) => {
      const blockCenter = center.clone().add(offset);
      const baseVariant = new THREE.Color(baseColor).offsetHSL(0.01 * index, 0.04, this.rng.range(-0.04, 0.08)).getHex();
      const accentVariant = new THREE.Color(accentColor).offsetHSL(0, 0.02, this.rng.range(-0.05, 0.1)).getHex();
      if (index === 0 || index === 3 || density >= 4) {
        this.createMegaStructure(blockCenter, baseVariant, accentVariant, density + 2 + (index % 2));
      } else {
        this.createTallStructure(blockCenter, baseVariant, accentVariant, 15 + density + index * 1.2);
      }
    });

    const plaza = this.addRaisedStaticObstacle(
      new THREE.Vector3(center.x, 0.18, center.z),
      new THREE.Vector3(12, 0.36, 12),
      new THREE.Color(accentColor).offsetHSL(0, -0.02, 0.04).getHex(),
      true,
      0.88,
      0.08
    );
    this.lootSpawnPoints.push(center.clone().add(new THREE.Vector3(0, plaza.height - 0.04, 0)));

    const streetCoverOffsets = [
      new THREE.Vector3(-8, 0, 6),
      new THREE.Vector3(10, 0, -4),
      new THREE.Vector3(-12, 0, -10),
      new THREE.Vector3(14, 0, 12)
    ];
    for (const offset of streetCoverOffsets) {
      const coverPosition = center.clone().add(offset);
      this.addStaticObstacle(
        coverPosition,
        new THREE.Vector2(this.rng.range(2.4, 4.2), this.rng.range(5.2, 7.6)),
        this.rng.range(2.1, 3.3),
        new THREE.Color(baseColor).offsetHSL(0.02, 0.02, -0.12).getHex(),
        false
      );
      this.lootSpawnPoints.push(coverPosition.clone().add(new THREE.Vector3(0, 0, 3.4)));
    }
  }

  private scatterScatteredBuildings(
    biome: Biome,
    count: number,
    minRadius: number,
    maxRadius: number,
    basePalette: number[],
    accentPalette: number[]
  ): void {
    for (let index = 0; index < count; index += 1) {
      const center = this.findBiomeFreePoint(biome, minRadius, maxRadius, 42);
      const baseColor = this.rng.pick(basePalette);
      const accentColor = this.rng.pick(accentPalette);
      const roll = this.rng.next();

      if (roll < 0.42) {
        this.createScatteredOutpost(center, baseColor, accentColor);
      } else if (roll < 0.74) {
        this.createTallStructure(center, baseColor, accentColor, this.rng.range(12.8, 18.4));
      } else {
        this.createSmallHut(center, baseColor, accentColor);
        const annexPoint = this.findBiomeFreePoint(biome, Math.max(minRadius, center.length() - 26), Math.min(maxRadius, center.length() + 26), 16);
        this.createSmallHut(
          annexPoint,
          new THREE.Color(baseColor).offsetHSL(0.01, 0.02, 0.04).getHex(),
          accentColor
        );
      }
    }
  }

  private createScatteredOutpost(center: THREE.Vector3, baseColor: number, accentColor: number): void {
    const boxCount = this.rng.int(2, 4);
    const boxes: Array<{ offset: THREE.Vector3; size: THREE.Vector2; height: number }> = [];
    for (let index = 0; index < boxCount; index += 1) {
      const offset = index === 0
        ? new THREE.Vector3(0, 0, 0)
        : new THREE.Vector3(this.rng.range(-14, 14), 0, this.rng.range(-14, 14));
      boxes.push({
        offset,
        size: new THREE.Vector2(this.rng.range(10.5, 16), this.rng.range(9.2, 14.8)),
        height: this.rng.range(4.2, 7.8)
      });
    }

    this.addTerrainPatch(
      center,
      this.rng.range(18, 28),
      this.rng.range(16, 24),
      new THREE.Color(baseColor).offsetHSL(0, 0.03, -0.08).getHex(),
      0.2,
      this.rng.range(-0.3, 0.3)
    );
    this.createCompound(center, baseColor, boxes);

    if (this.rng.next() > 0.38) {
      const hutOffset = new THREE.Vector3(this.rng.range(-18, 18), 0, this.rng.range(-18, 18));
      this.createSmallHut(
        center.clone().add(hutOffset),
        new THREE.Color(baseColor).offsetHSL(0.01, 0.02, 0.06).getHex(),
        accentColor
      );
    }

    if (this.rng.next() > 0.52) {
      const towerOffset = new THREE.Vector3(this.rng.range(-16, 16), 0, this.rng.range(-16, 16));
      this.createTallStructure(
        center.clone().add(towerOffset),
        new THREE.Color(baseColor).offsetHSL(0, 0.03, -0.02).getHex(),
        accentColor,
        this.rng.range(11.4, 14.4)
      );
    }

    const coverOffsets = [
      new THREE.Vector3(-8, 0, 6),
      new THREE.Vector3(8, 0, -6),
      new THREE.Vector3(-10, 0, -8),
      new THREE.Vector3(10, 0, 8)
    ];
    for (const coverOffset of coverOffsets) {
      if (this.rng.next() > 0.65) {
        continue;
      }

      const coverPoint = center.clone().add(coverOffset.clone().multiplyScalar(this.rng.range(0.7, 1.25)));
      this.addStaticObstacle(
        coverPoint,
        new THREE.Vector2(this.rng.range(2.4, 4.4), this.rng.range(2.2, 4)),
        this.rng.range(2.1, 3.4),
        new THREE.Color(accentColor).offsetHSL(0, -0.02, -0.1).getHex(),
        false
      );
      this.lootSpawnPoints.push(coverPoint.clone().add(new THREE.Vector3(0, 0, 3.1)));
    }
  }

  private createSmallHut(center: THREE.Vector3, baseColor: number, accentColor: number): void {
    const footprint = new THREE.Vector2(this.rng.range(7.4, 10.4), this.rng.range(7, 9.8));
    const hutHeight = this.rng.range(3.2, 4.4);
    const patchColor = new THREE.Color(baseColor).offsetHSL(0, 0.03, -0.1).getHex();
    this.addTerrainPatch(center, footprint.x * 1.4, footprint.y * 1.26, patchColor, 0.2, this.rng.range(-0.2, 0.2));
    this.createStructureShell(center, footprint, hutHeight, baseColor, true);
    this.addCompoundDecor(center, footprint, hutHeight, accentColor);

    const crateOffset = new THREE.Vector3(footprint.x * 0.7, 0, footprint.y * 0.46);
    this.addStaticObstacle(
      center.clone().add(crateOffset),
      new THREE.Vector2(1.8, 1.8),
      1.6,
      new THREE.Color(accentColor).offsetHSL(0, 0.02, -0.06).getHex(),
      false
    );
    this.lootSpawnPoints.push(center.clone().add(new THREE.Vector3(0, 0, 0)));
  }

  private addResourceNodeAt(position: THREE.Vector3, materialType?: MaterialType): void {
    const node = this.createResourceNode(
      position,
      materialType ?? this.pickResourceMaterialForBiome(position),
      this.resourceNodes.length
    );
    this.resourceNodes.push(node);
    this.environmentGroup.add(node.mesh);
    this.raycastTargets.push(node.mesh);
    this.cameraObstacles.push(node.mesh);
  }

  private populateRegularBiomeCover(): void {
    for (let i = 0; i < this.getScaledCoverLoopCount(10 * MAP_SCALE); i += 1) {
      const point = this.findBiomeFreePoint('regular', MAP_RADIUS * 0.12, MAP_RADIUS * 0.96, 5.2);
      this.addResourceNodeAt(point, this.rng.next() > 0.24 ? 'wood' : 'stone');
    }

    for (let i = 0; i < this.getScaledCoverLoopCount(5 * MAP_SCALE); i += 1) {
      const clusterCenter = this.findBiomeFreePoint('regular', MAP_RADIUS * 0.16, MAP_RADIUS * 0.96, 14);
      this.createRockCluster(clusterCenter, this.rng.int(3, 6), this.rng.range(10, 18));
    }

    for (let i = 0; i < this.getScaledCoverLoopCount(3 * MAP_SCALE); i += 1) {
      const hutCenter = this.findBiomeFreePoint('regular', MAP_RADIUS * 0.18, MAP_RADIUS * 0.94, 16);
      this.createSmallHut(
        hutCenter,
        this.rng.pick([0x6f735f, 0x677463, 0x7b7a63, 0x6a7267]),
        this.rng.pick([0xc3d5cf, 0xf0ddb0, 0xb2d3e0])
      );

      for (let treeIndex = 0; treeIndex < Math.round(3 * COVER_DENSITY_MULTIPLIER); treeIndex += 1) {
        const treePoint = this.findBiomeFreePoint('regular', MAP_RADIUS * 0.18, MAP_RADIUS * 0.96, 5);
        this.addResourceNodeAt(treePoint, 'wood');
      }
    }
  }

  private populateForestBiomeCover(): void {
    for (let i = 0; i < this.getScaledCoverLoopCount(4 * MAP_SCALE); i += 1) {
      const clusterCenter = this.findBiomeFreePoint('forest', MAP_RADIUS * 0.18, MAP_RADIUS * 0.96, 12);
      const clusterRadius = this.rng.range(8, 14);
      const treeCount = Math.max(1, Math.round(this.rng.int(6, 10) * COVER_DENSITY_MULTIPLIER));

      for (let treeIndex = 0; treeIndex < treeCount; treeIndex += 1) {
        const point = clusterCenter.clone().add(randomPointInCircle(this.rng, clusterRadius));
        if (point.length() >= MAP_RADIUS - 8 || this.getBiomeAtPosition(point) !== 'forest' || !this.isPointClear(point, 3.8)) {
          continue;
        }
        this.addResourceNodeAt(point, 'wood');
      }

      if (this.rng.next() > 0.34) {
        const rockPoint = clusterCenter.clone().add(randomPointInCircle(this.rng, clusterRadius * 0.55));
        if (rockPoint.length() < MAP_RADIUS - 12 && this.getBiomeAtPosition(rockPoint) === 'forest' && this.isPointClear(rockPoint, 8)) {
          this.createRockCluster(rockPoint, this.rng.int(2, 4), this.rng.range(6, 10));
        }
      }
    }

    for (let i = 0; i < this.getScaledCoverLoopCount(7 * MAP_SCALE); i += 1) {
      const point = this.findBiomeFreePoint('forest', MAP_RADIUS * 0.18, MAP_RADIUS * 0.96, 4.2);
      this.addResourceNodeAt(point, this.rng.next() > 0.9 ? 'stone' : 'wood');
    }
  }

  private populateTerrainRelief(): void {
    const moundCount = this.graphicsQuality === 'low' ? 10 : this.graphicsQuality === 'medium' ? 11 : 14;
    const biomeOrder: Biome[] = ['regular', 'forest', 'desert'];
    const biomeColors: Record<Biome, number[]> = {
      regular: [0x6e8855, 0x748d5c, 0x5f774a],
      forest: [0x3f693d, 0x477443, 0x355a35],
      desert: [0xbea262, 0xc9ad6d, 0xaa8f56]
    };

    for (let i = 0; i < moundCount; i += 1) {
      const biome = biomeOrder[i % biomeOrder.length];
      const center = this.findBiomeFreePoint(biome, MAP_RADIUS * 0.18, MAP_RADIUS * 0.96, this.rng.range(34, 46));
      if (this.isPointInWater(center, 20)) {
        continue;
      }

      this.addTerrainMound(
        center,
        this.rng.range(26, 44),
        this.rng.range(24, 42),
        this.rng.range(1.4, 4.8),
        this.rng.pick(biomeColors[biome])
      );
    }
  }

  private addTerrainMound(center: THREE.Vector3, radiusX: number, radiusZ: number, height: number, color: number): void {
    const mound = new THREE.Mesh(
      new THREE.SphereGeometry(1, this.graphicsQuality === 'low' ? 18 : 22, this.graphicsQuality === 'low' ? 9 : 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      new THREE.MeshStandardMaterial({ color, roughness: 0.98, metalness: 0.01 })
    );
    mound.position.set(center.x, height - 0.08, center.z);
    mound.scale.set(radiusX, height, radiusZ);
    this.environmentGroup.add(mound);
    this.terrainMounds.push({
      center: center.clone(),
      radiusX,
      radiusZ,
      height
    });
  }

  private createRockCluster(center: THREE.Vector3, count: number, radius: number): void {
    for (let i = 0; i < count; i += 1) {
      const offset = randomPointInCircle(this.rng, radius);
      const point = center.clone().add(offset);
      if (!this.isPointClear(point, 5.5)) {
        continue;
      }

      const size = new THREE.Vector2(this.rng.range(3.2, 6.8), this.rng.range(3, 6.2));
      const height = this.rng.range(2.4, 5.6);
      this.addRockObstacle(point, size, height);
    }
  }

  private createCentralArena(): void {
    this.addGroundDisc(14, 0x7c6242, 0.015, 0.7);

    const innerRing = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(this.makeCirclePoints(14, 48)),
      new THREE.LineBasicMaterial({ color: 0xffe1ac, opacity: 0.45, transparent: true })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.08;
    this.environmentGroup.add(innerRing);

    const coverPoints = [
      new THREE.Vector3(-6, 0, -6),
      new THREE.Vector3(6, 0, -6),
      new THREE.Vector3(-6, 0, 6),
      new THREE.Vector3(6, 0, 6)
    ];

    for (const point of coverPoints) {
      this.addStaticObstacle(point, new THREE.Vector2(3.6, 3.6), 2.8, 0x6b7078, false);
      this.lootSpawnPoints.push(point.clone().add(new THREE.Vector3(0, 0, 3.2)));
    }

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.7, 8.5, 12),
      new THREE.MeshStandardMaterial({ color: 0x404c59, roughness: 0.7, metalness: 0.4 })
    );
    mast.position.set(0, 4.25, 0);
    this.environmentGroup.add(mast);

    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.2, 0),
      new THREE.MeshStandardMaterial({ color: 0xffc76a, emissive: 0xff9a3d, emissiveIntensity: 0.6, roughness: 0.25 })
    );
    beacon.position.set(0, 9.5, 0);
    this.environmentGroup.add(beacon);
  }

  private addCompoundDecor(position: THREE.Vector3, size: THREE.Vector2, height: number, color: number): void {
    const trimColor = new THREE.Color(color).offsetHSL(0.02, 0.08, 0.16);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(size.x * 0.28, 0.22, size.y * 0.18),
      new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.55, metalness: 0.12 })
    );
    trim.position.set(position.x, height * 0.6, position.z + size.y * 0.52);
    this.environmentGroup.add(trim);

    const vent = new THREE.Mesh(
      new THREE.BoxGeometry(size.x * 0.18, 0.18, size.y * 0.18),
      new THREE.MeshStandardMaterial({ color: 0x4a5764, roughness: 0.66, metalness: 0.16 })
    );
    vent.position.set(position.x - size.x * 0.14, height + 0.46, position.z - size.y * 0.1);
    this.environmentGroup.add(vent);
  }

  private addRockObstacle(position: THREE.Vector3, size: THREE.Vector2, height: number): void {
    const terrainY = this.sampleBaseTerrainHeight(position.x, position.z);
    const mesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: 0x6f7a80, roughness: 0.92, metalness: 0.06 })
    );
    mesh.position.set(position.x, terrainY + height * 0.42, position.z);
    mesh.scale.set(size.x * 0.4, height * 0.34, size.y * 0.4);
    mesh.rotation.set(this.rng.range(-0.24, 0.24), this.rng.range(0, Math.PI * 2), this.rng.range(-0.2, 0.2));
    this.environmentGroup.add(mesh);
    this.tagTarget(mesh, 'static', null);

    const obstacle: ObstacleBox = {
      minX: position.x - size.x * 0.5,
      maxX: position.x + size.x * 0.5,
      minZ: position.z - size.y * 0.5,
      maxZ: position.z + size.y * 0.5,
      height: terrainY + height,
      mesh
    };

    this.staticObstacles.push(obstacle);
    this.raycastTargets.push(mesh);
    this.cameraObstacles.push(mesh);
  }

  private spawnResourceNodes(): void {
    for (let i = 0; i < RESOURCE_RESPAWN_COUNT; i += 1) {
      const position = this.findFreePoint(MAP_RADIUS - 10, 4.5);
      const materialType = this.pickResourceMaterialForBiome(position);
      const node = this.createResourceNode(position, materialType, i);
      this.resourceNodes.push(node);
      this.environmentGroup.add(node.mesh);
      this.raycastTargets.push(node.mesh);
      this.cameraObstacles.push(node.mesh);
    }
  }

  private pickResourceMaterialForBiome(position: THREE.Vector3): MaterialType {
    const biome = this.getBiomeAtPosition(position);
    const materialTypes: MaterialType[] =
      biome === 'forest'
        ? ['wood', 'wood', 'wood', 'wood', 'wood', 'wood', 'stone', 'stone', 'metal']
        : biome === 'desert'
          ? ['wood', 'stone', 'stone', 'stone', 'stone', 'metal', 'metal']
          : ['wood', 'wood', 'wood', 'wood', 'stone', 'stone', 'metal'];
    return this.rng.pick(materialTypes);
  }

  private createResourceNode(position: THREE.Vector3, materialType: MaterialType, index: number): ResourceNode {
    const mesh = new THREE.Group();
    const color = RESOURCE_COLORS[materialType];
    const biome = this.getBiomeAtPosition(position);
    const terrainY = this.sampleBaseTerrainHeight(position.x, position.z);

    if (materialType === 'wood') {
      const trunkHeight = biome === 'forest' ? 3.6 : biome === 'desert' ? 2.8 : 3.1;
      const canopySize = biome === 'forest' ? 2.25 : biome === 'desert' ? 1.45 : 1.9;
      const canopyColor = biome === 'forest' ? 0x4e7045 : biome === 'desert' ? 0x899153 : 0x64834c;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.6, trunkHeight, 8),
        new THREE.MeshLambertMaterial({ color: 0x6b543f })
      );
      trunk.position.y = trunkHeight * 0.5;

      const canopy = new THREE.Mesh(
        createBroadleafCanopy(canopySize),
        new THREE.MeshLambertMaterial({ color: canopyColor, vertexColors: true })
      );
      canopy.position.y = trunkHeight + (canopySize * 0.92);
      mesh.add(trunk, canopy);
    } else {
      const base = new THREE.Mesh(
        new THREE.DodecahedronGeometry(materialType === 'stone' ? 1.6 : 1.35, 0),
        new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: materialType === 'metal' ? 0.45 : 0 })
      );
      base.position.y = materialType === 'stone' ? 1.3 : 1.1;
      mesh.add(base);

      if (materialType === 'metal') {
        const brace = new THREE.Mesh(
          new THREE.BoxGeometry(1.2, 0.4, 1.2),
          new THREE.MeshStandardMaterial({ color: 0xbec8cf, roughness: 0.55, metalness: 0.8 })
        );
        brace.position.y = 2.4;
        mesh.add(brace);
      }
    }

    mesh.position.set(position.x, terrainY, position.z);

    const node: ResourceNode = {
      id: `resource-${index}`,
      mesh,
      position: position.clone(),
      materialType,
      health: materialType === 'wood' ? 100 : 120,
      totalYield: materialType === 'metal' ? 48 : 60,
      yieldPerHit: materialType === 'metal' ? 10 : 12,
      obstacle: {
        minX: position.x - 1.45,
        maxX: position.x + 1.45,
        minZ: position.z - 1.45,
        maxZ: position.z + 1.45,
        height: terrainY + (materialType === 'wood' ? 3.5 : 2.7),
        mesh
      }
    };
    this.tagTarget(mesh, 'resource', node);
    return node;
  }

  private makeSkyDropStart(groundSpawn: THREE.Vector3, playerControlled: boolean): THREE.Vector3 {
    const horizontalStart = playerControlled
      ? clampToCircle(
          groundSpawn.clone().add(randomPointInCircle(this.rng, MAP_RADIUS * 0.045)),
          WORLD_CENTER,
          MAP_RADIUS - PLAYER_SPAWN_PADDING - 1
        )
      : clampToCircle(
          groundSpawn.clone().add(randomPointInCircle(this.rng, MAP_RADIUS * 0.18)),
          WORLD_CENTER,
          MAP_RADIUS * 0.42
        );
    horizontalStart.y = SKYDIVE_ALTITUDE + (playerControlled ? 0 : this.rng.range(-4, 4));
    return horizontalStart;
  }

  private spawnParticipants(): void {
    const participantCount = this.getParticipantCount();
    const botCount = this.getBotCount();
    this.participantSpawns = this.generateParticipantSpawns(participantCount, this.getTeamSize());

    const localId = this.networkClient?.playerId || 'player-local';
    let localSpawn = this.participantSpawns[0];
    let localDropStart = this.makeSkyDropStart(this.participantSpawns[0], true);

    if (this.networkClient && this.options.dropStartPositions && this.options.dropStartPositions[localId]) {
      const pos = this.options.dropStartPositions[localId];
      localDropStart = new THREE.Vector3(pos[0], pos[1], pos[2]);
      localSpawn = new THREE.Vector3(pos[0], 0, pos[2]);
    }

    this.player = this.createActor(
      'player',
      localSpawn,
      0x2dd4bf,
      0x4fd1ff,
      0,
      localDropStart
    );
    this.player.id = localId;
    this.player.name = this.options.localPlayerName || 'Player';
    this.player.yaw = this.cameraYaw;
    // The player starts above the island, but must steer toward the actual
    // validated spawn point. Landing at dropStart put the player in the
    // center-water staging area, away from the guaranteed starter kit, so
    // bots could kill the player before the round was meaningfully playable.
    this.player.dropTarget.copy(localSpawn).setY(0);
    this.actors.push(this.player);

    if (this.networkClient) {
      this.refreshActorPresentations();
      this.cameraYaw = Math.PI;
      this.cameraPitch = -0.16;
      this.cameraRigInitialized = false;
      this.lastFirstPersonView = false;
      return;
    }

    for (let i = 0; i < botCount; i += 1) {
      const spawn = this.participantSpawns[i + 1];
      const bot = this.createActor(
        'bot',
        spawn,
        new THREE.Color().setHSL(this.rng.next(), 0.45, 0.55).getHex(),
        0xffffff,
        this.getTeamIdForParticipant(i + 1),
        this.makeSkyDropStart(spawn, false)
      );
      const profile = generateBotSkillProfile(this.rng);
      bot.ai = {
        state: 'roam',
        profile,
        destination: spawn.clone(),
        path: [],
        pathIndex: 0,
        decisionTimer: profile.reactionTime,
        repathTimer: 0,
        senseTimer: this.getBotSenseInterval(false),
        strafeDirection: this.rng.next() > 0.5 ? 1 : -1,
        strafeTimer: this.rng.range(1.2, 2.1),
        buildCooldown: this.rng.range(1.4, 3.4),
        harvestTimer: this.rng.range(0.45, 1.1),
        targetMemoryTimer: 0,
        burstShotsRemaining: 0,
        burstCooldownTimer: 0,
        healTimer: 0,
        retreatTimer: 0
      };
      this.giveBotStarterLoadout(bot);
      this.actors.push(bot);
    }

    this.refreshActorPresentations();
    this.cameraYaw = Math.PI;
    this.cameraPitch = -0.16;
    this.cameraRigInitialized = false;
    this.lastFirstPersonView = false;
  }

  private createActor(
    kind: ActorKind,
    groundSpawn: THREE.Vector3,
    color: number,
    accent: number,
    teamId: number,
    dropStart: THREE.Vector3
  ): Actor {
    const group = new THREE.Group();
    const visualRoot = new THREE.Group();

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;

    const appearance = createOperatorAppearance(color, accent);
    const hitTargetMaterial = new THREE.MeshBasicMaterial({ visible: false });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 1.34, 10), hitTargetMaterial);
    body.position.y = 1.36;
    body.add(appearance.torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 12), hitTargetMaterial);
    head.position.y = 2.34;
    head.add(appearance.helmet);

    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.48, 1.76, 0.04);
    leftArmPivot.add(appearance.sleeve);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.48, 1.76, 0.04);
    rightArmPivot.add(appearance.sleeve.clone());

    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.18, 0.7, 0.02);
    leftLegPivot.add(appearance.boot);

    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.18, 0.7, 0.02);
    rightLegPivot.add(appearance.boot.clone());

    const heldItemRoot = new THREE.Group();
    heldItemRoot.position.set(0.58, 1.54, 0.24);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.02, 1.18, 24),
      new THREE.MeshBasicMaterial({
        color: kind === 'player' ? 0x3bdad6 : 0xff7c70,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.48
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;

    const healthBarRoot = new THREE.Group();
    healthBarRoot.position.set(0, 3.35, 0);

    const healthBarBack = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x081018, transparent: true, opacity: 0.86, depthWrite: false, depthTest: false })
    );

    const healthBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.96, 0.09),
      new THREE.MeshBasicMaterial({ color: 0x66e37c, transparent: true, opacity: 0.96, depthWrite: false, depthTest: false })
    );
    healthBarFill.position.set(0, 0, 0.01);

    const healthBarFrame = new THREE.Mesh(
      new THREE.PlaneGeometry(1.16, 0.24),
      new THREE.MeshBasicMaterial({ color: 0xcfe6f2, transparent: true, opacity: 0.42, depthWrite: false, depthTest: false })
    );
    healthBarFrame.position.z = -0.005;

    healthBarRoot.add(healthBarFrame, healthBarBack, healthBarFill);

    const parachute = createParafoil(color, accent, this.graphicsQuality !== 'low');

    visualRoot.add(
      body,
      head,
      leftArmPivot,
      rightArmPivot,
      leftLegPivot,
      rightLegPivot,
      heldItemRoot
    );
    group.add(shadow, visualRoot, ring, healthBarRoot, parachute);
    group.position.copy(dropStart);
    group.rotation.y = Math.PI;

    this.actorGroup.add(group);
    this.raycastTargets.push(body, head);

    const inventory: InventoryState = {
      mode: 'harvest',
      weapons: [],
      weaponIndex: 0,
      ammo: { light: 0, shells: 0 },
      materials: { wood: kind === 'player' ? 100 : BOT_STARTER_WOOD, stone: kind === 'player' ? 0 : BOT_STARTER_STONE, metal: 0 }
    };

    const actor: Actor = {
      id: `${kind}-${this.actors.length}`,
      kind,
      teamId,
      group,
      visualRoot,
      bodyMesh: body,
      headMesh: head,
      ringMesh: ring,
      shadowMesh: shadow,
      leftArmPivot,
      rightArmPivot,
      leftLegPivot,
      rightLegPivot,
      healthBarRoot,
      healthBarFill,
      bodyParts: [visualRoot, shadow],
      detailParts: [leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot],
      heldItemRoot,
      heldItemMesh: null,
      heldItemKey: 'hidden',
      parachuteGroup: parachute,
      position: group.position.clone(),
      previousPosition: group.position.clone(),
      lastPosition: group.position.clone(),
      verticalVelocity: 0,
      yaw: Math.PI,
      radius: ACTOR_RADIUS,
      health: 100,
      maxHealth: 100,
      alive: true,
      grounded: false,
      inventory,
      fireCooldown: 0,
      reloadTimer: 0,
      reloadWeaponId: null,
      harvestCooldown: 0,
      eliminationCount: 0,
      moveBlend: 0,
      stepTime: this.rng.range(0, Math.PI * 2),
      spawnState: 'parachuting',
      spawnTimer: 0,
      spawnProtectionTimer: 0,
      dropStart: dropStart.clone(),
      dropTarget: groundSpawn.clone()
    };

    for (const child of [body, head]) {
      child.userData.kind = 'actor';
      child.userData.ref = actor;
    }

    return actor;
  }

  private refreshActorPresentations(): void {
    const playerTeamId = this.player.teamId;

    for (const actor of this.actors) {
      actor.kind = actor === this.player ? 'player' : 'bot';

      const ringMaterial = actor.ringMesh.material as THREE.MeshBasicMaterial;
      ringMaterial.color.setHex(
        actor === this.player ? 0x3bdad6 : actor.teamId === playerTeamId ? 0x6cf0b2 : 0xff7c70
      );
      actor.ringMesh.visible = actor !== this.player;
      actor.healthBarRoot.visible = actor !== this.player;
      actor.parachuteGroup.visible = actor.spawnState === 'parachuting';
      this.syncActorLoadoutVisual(actor);
    }
  }

  private syncActorLoadoutVisual(actor: Actor): void {
    const canShowHeldItem = actor.alive && actor.spawnState === 'grounded';
    const equippedWeapon = canShowHeldItem && actor.inventory.mode === 'weapon'
      ? this.getEquippedWeapon(actor)
      : null;
    const nextKey = actor === this.player && this.isBuildMode() && canShowHeldItem
      ? `build-${this.selectedBuildPiece}`
      : equippedWeapon?.definition.id ?? (canShowHeldItem && actor.inventory.mode === 'harvest' ? 'harvest' : 'hidden');
    if (nextKey !== actor.heldItemKey) {
      if (actor.heldItemMesh) {
        actor.heldItemRoot.remove(actor.heldItemMesh);
        this.disposeObject(actor.heldItemMesh);
        actor.heldItemMesh = null;
      }

      if (nextKey === 'harvest') {
        const tool = this.createHarvestToolMesh();
        tool.scale.setScalar(0.84);
        tool.position.set(0.02, -0.04, -0.08);
        tool.rotation.set(0.08, Math.PI * 0.96, 0.22);
        actor.heldItemRoot.add(tool);
        actor.heldItemMesh = tool;
      } else if (nextKey.startsWith('build-')) {
        const tool = this.createBuildToolMesh();
        tool.scale.setScalar(0.8);
        tool.rotation.set(0.18, Math.PI * 0.95, 0.1);
        actor.heldItemRoot.add(tool);
        actor.heldItemMesh = tool;
      } else if (equippedWeapon) {
        const gun = this.createWeaponDisplayModel(equippedWeapon.definition, 'pickup');
        gun.scale.setScalar(0.78);
        gun.rotation.set(0.22, Math.PI * 0.95, 0.08);
        actor.heldItemRoot.add(gun);
        actor.heldItemMesh = gun;
      }

      actor.heldItemKey = nextKey;
    }

    actor.heldItemRoot.visible = nextKey !== 'hidden';
  }

  private getParticipantCount(): number {
    const totalParticipants = BOT_COUNT + 1;
    if (!this.isDuosMode()) {
      return totalParticipants;
    }

    return Math.max(DUOS_TEAM_SIZE, totalParticipants - (totalParticipants % DUOS_TEAM_SIZE));
  }

  private getBotCount(): number {
    return this.getParticipantCount() - 1;
  }

  private getTeamSize(): number {
    return this.isDuosMode() ? DUOS_TEAM_SIZE : 1;
  }

  private getTeamIdForParticipant(participantIndex: number): number {
    return this.isDuosMode() ? Math.floor(participantIndex / DUOS_TEAM_SIZE) : participantIndex;
  }

  private isDuosMode(): boolean {
    return this.matchMode === 'duos';
  }

  private spawnLoot(): void {
    if (this.networkClient) return;
    this.spawnStarterLoadout(this.participantSpawns[0]);
    const priorityWeapons = [WEAPON_DEFINITIONS[0], WEAPON_DEFINITIONS[2], WEAPON_DEFINITIONS[1]];

    for (let i = 0; i < this.lootSpawnPoints.length; i += 1) {
      const point = this.lootSpawnPoints[i];
      if (i < 18) {
        const weapon = priorityWeapons[i % priorityWeapons.length];
        this.createWeaponPickup(point, weapon, true);
      } else {
        this.spawnRandomFloorLoot(point, false);
      }

      if (this.isDuosMode()) {
        this.spawnRandomFloorLoot(this.getNearbyLootPoint(point), true);
      }
    }

    const points = getFieldWeaponPoints(this.isOpenFieldLoot);
    for (const [index, point] of points.entries()) {
      this.createWeaponPickup(new THREE.Vector3(point.x, 0, point.z), priorityWeapons[index % priorityWeapons.length], true);
    }

    for (const [index, spot] of [[-5, 0], [5, 0], [0, 7]].entries()) {
      const point = findOpenLootPoint(spot[0], spot[1], this.isOpenFieldLoot, 34);
      if (point) this.createWeaponPickup(new THREE.Vector3(point.x, 0, point.z), priorityWeapons[index], true);
    }

    this.spawnMedkits();
  }

  private isOpenFieldLoot = (x: number, z: number): boolean => {
    const point = new THREE.Vector3(x, 0, z);
    return Math.hypot(x, z) < MAP_RADIUS - 5 &&
      this.isPointClear(point, 1.3) &&
      this.resourceNodes.every((node) => horizontalDistance(point, node.position) > 2.3) &&
      this.loot.every((pickup) => horizontalDistance(point, pickup.position) > 3.2);
  };

  private spawnRandomFloorLoot(position: THREE.Vector3, guaranteedSpawn: boolean): void {
    const roll = this.rng.next();
    if (!guaranteedSpawn && roll < 0.18) {
      return;
    }

    if (roll < 0.54) {
      this.createWeaponPickup(position, this.rng.pick(WEAPON_DEFINITIONS), false);
      return;
    }

    if (roll < 0.82) {
      const ammoType = this.rng.next() < 0.72 ? 'light' : 'shells';
      const amount = ammoType === 'light' ? this.rng.int(16, 32) : this.rng.int(6, 14);
      this.createAmmoPickup(position, ammoType, amount);
      return;
    }

    const materialType = this.rng.pick(['wood', 'wood', 'stone', 'metal'] as MaterialType[]);
    const amount = materialType === 'wood' ? this.rng.int(20, 40) : this.rng.int(14, 28);
    this.createMaterialPickup(position, materialType, amount);
  }

  private getNearbyLootPoint(origin: THREE.Vector3): THREE.Vector3 {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const point = origin.clone().add(new THREE.Vector3(this.rng.range(-2.2, 2.2), 0, this.rng.range(-2.2, 2.2)));
      if (horizontalDistance(WORLD_CENTER, point) > MAP_RADIUS - 6 || this.isPointInWater(point, 0.4)) {
        continue;
      }
      return point;
    }

    return origin.clone();
  }

  private spawnMedkits(): void {
    const candidates = [...this.lootSpawnPoints];
    const medkitCount = Math.min(MEDKIT_SPAWN_COUNT, candidates.length);

    for (let i = 0; i < medkitCount; i += 1) {
      const index = this.rng.int(0, candidates.length - 1);
      const [point] = candidates.splice(index, 1);
      if (!point) {
        break;
      }
      this.createMedkitPickup(this.getNearbyLootPoint(point));
    }
  }

  private createWeaponPickup(position: THREE.Vector3, weapon: WeaponDefinition, guaranteed: boolean, id?: string): void {
    const mesh = new THREE.Group();

    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 0.8, 0.16, 12),
      new THREE.MeshStandardMaterial({ color: guaranteed ? 0x273446 : 0x1f242d, roughness: 0.72, metalness: 0.2 })
    );
    plate.position.y = 0.16;

    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.08, 20),
      new THREE.MeshStandardMaterial({ color: weapon.color, emissive: weapon.color, emissiveIntensity: guaranteed ? 0.45 : 0.18, transparent: true, opacity: guaranteed ? 0.7 : 0.38 })
    );
    glow.position.y = 0.24;

    const weaponMesh = this.createWeaponDisplayModel(weapon, 'pickup');
    weaponMesh.position.y = 0.86;
    weaponMesh.rotation.y = guaranteed ? -0.34 : 0.24;
    weaponMesh.rotation.z = guaranteed ? 0.08 : -0.1;
    mesh.add(plate, glow, weaponMesh);
    if (guaranteed) {
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.16, 2.6, 6, 1, true),
        new THREE.MeshBasicMaterial({ color: weapon.color, transparent: true, opacity: 0.58, depthWrite: false })
      );
      beacon.position.y = 1.60;
      mesh.add(beacon);
    }

    const pickup: LootPickup = {
      id: id ?? `loot-weapon-${this.loot.length}`,
      kind: 'weapon',
      mesh,
      position: position.clone(),
      weapon,
      bobOffset: this.rng.range(0, Math.PI * 2)
    };

    this.attachPickup(pickup);
  }

  private createAmmoPickup(position: THREE.Vector3, ammoType: 'light' | 'shells', amount: number, id?: string): void {
    const mesh = new THREE.Group();
    const baseColor = ammoType === 'light' ? 0xffd166 : 0xff924c;

    for (let i = 0; i < 3; i += 1) {
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.75, 8),
        new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.45, metalness: 0.3 })
      );
      shell.position.set((i - 1) * 0.32, 0.5, (i % 2) * 0.2 - 0.1);
      mesh.add(shell);
    }

    const pickup: LootPickup = {
      id: id ?? `loot-ammo-${this.loot.length}`,
      kind: 'ammo',
      mesh,
      position: position.clone(),
      ammoType,
      amount,
      bobOffset: this.rng.range(0, Math.PI * 2)
    };

    this.attachPickup(pickup);
  }

  private createMaterialPickup(position: THREE.Vector3, materialType: MaterialType, amount: number, id?: string): void {
    const mesh = new THREE.Group();
    const color = materialType === 'wood' ? 0xb97a3d : materialType === 'stone' ? 0xa1a9b2 : 0x9fb6c8;
    const pickupAmount = Math.max(FLOOR_MATERIAL_PICKUP_AMOUNT, amount);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 1.05, 1.05),
      new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: materialType === 'metal' ? 0.55 : 0.08 })
    );
    box.position.y = 0.7;
    mesh.add(box);

    const pickup: LootPickup = {
      id: id ?? `loot-material-${this.loot.length}`,
      kind: 'material',
      mesh,
      position: position.clone(),
      materialType,
      amount: pickupAmount,
      bobOffset: this.rng.range(0, Math.PI * 2)
    };

    this.attachPickup(pickup);
  }

  private createMedkitPickup(position: THREE.Vector3, id?: string): void {
    const mesh = new THREE.Group();

    const bagMaterial = new THREE.MeshStandardMaterial({ color: 0xc83d55, roughness: 0.58, metalness: 0.04 });
    const accentMaterial = new THREE.MeshStandardMaterial({ color: 0xf7f7f7, roughness: 0.34 });

    const bag = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.78, 0.9), bagMaterial);
    bag.position.y = 0.64;

    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.18, 0.94), new THREE.MeshStandardMaterial({ color: 0xeb667b, roughness: 0.44 }));
    lid.position.y = 1.02;

    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 8, 16), new THREE.MeshStandardMaterial({ color: 0x7f2330, roughness: 0.7 }));
    strap.rotation.x = Math.PI * 0.5;
    strap.position.y = 1.12;

    const crossVertical = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 0.08), accentMaterial);
    crossVertical.position.set(0, 0.76, 0.47);

    const crossHorizontal = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.08), accentMaterial);
    crossHorizontal.position.set(0, 0.76, 0.47);

    mesh.add(bag, lid, strap, crossVertical, crossHorizontal);

    const pickup: LootPickup = {
      id: id ?? `loot-medkit-${this.loot.length}`,
      kind: 'medkit',
      mesh,
      position: position.clone(),
      bobOffset: this.rng.range(0, Math.PI * 2)
    };

    this.attachPickup(pickup);
  }

  private attachPickup(pickup: LootPickup): void {
    const terrainY = this.sampleBaseTerrainHeight(pickup.position.x, pickup.position.z);
    pickup.position.y = Math.max(pickup.position.y, terrainY);
    pickup.mesh.position.copy(pickup.position);
    this.lootGroup.add(pickup.mesh);
    this.loot.push(pickup);
  }

  private initializeStorm(): void {
    this.storm = {
      mode: 'pause',
      phaseIndex: 0,
      timer: 0,
      currentCenter: new THREE.Vector3(),
      currentRadius: MAP_RADIUS - 3,
      startCenter: new THREE.Vector3(),
      startRadius: MAP_RADIUS - 3,
      targetCenter: new THREE.Vector3(),
      targetRadius: STORM_PHASES[0]?.targetRadius ?? MAP_RADIUS - 3,
      currentDamagePerSecond: STORM_PHASES[0]?.damagePerSecond ?? 1
    };

    this.prepareNextStormTarget();

    const stormGeometry = new THREE.CylinderGeometry(1, 1, 28, 64, 6, true);
    const positions = stormGeometry.attributes.position;
    const stormColors = new Float32Array(positions.count * 4);
    for (let i = 0; i < positions.count; i += 1) {
      const height = positions.getY(i) / 28 + 0.5;
      const band = 1 - THREE.MathUtils.smoothstep(0.10, 1, height);
      stormColors.set([1, 1, 1, band * 0.76], i * 4);
    }
    stormGeometry.setAttribute('color', new THREE.BufferAttribute(stormColors, 4));
    const stormMaterial = new THREE.MeshBasicMaterial({
      color: 0x7657c0,
      vertexColors: true,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true
    });

    this.stormWall = new THREE.Mesh(stormGeometry, stormMaterial);
    this.stormGroup.add(this.stormWall);

    this.safeZoneDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 64),
      new THREE.MeshBasicMaterial({ color: 0xffefba, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false })
    );
    this.safeZoneDisc.rotation.x = -Math.PI / 2;
    this.safeZoneDisc.position.y = 0.03;
    this.stormGroup.add(this.safeZoneDisc);

    this.safeZoneRing = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(this.makeCirclePoints(1, 64)),
      new THREE.LineBasicMaterial({ color: 0xfff4cb, transparent: true, opacity: 0.82 })
    );
    this.safeZoneRing.rotation.x = -Math.PI / 2;
    this.safeZoneRing.position.y = 0.05;
    this.stormGroup.add(this.safeZoneRing);

    this.updateStormVisuals();
  }

  private ensurePreviewMesh(): void {
    if (this.previewMesh) {
      this.buildGroup.remove(this.previewMesh);
      this.disposeObject(this.previewMesh);
      this.previewMesh = null;
    }

    this.previewMesh = this.createBuildMesh(this.selectedBuildPiece, 0x7be0f6, true);
    this.previewMesh.visible = false;
    this.buildGroup.add(this.previewMesh);
  }

  private fixedUpdate(dt: number): void {
    if (this.timedMessage) {
      this.timedMessage.timeRemaining -= dt;
      if (this.timedMessage.timeRemaining <= 0) {
        this.timedMessage = null;
      }
    }

    this.wheelCooldown = Math.max(0, this.wheelCooldown - dt);

    if (this.state === 'ended') {
      if (this.options.showEndScreen !== false && this.justPressedKeys.has('Enter')) {
        this.resetMatch();
      }
      return;
    }

    this.matchTime += dt;
    this.simulationTick = (this.simulationTick + 1) % 12;
    for (const actor of this.actors) {
      actor.previousPosition.copy(actor.position);
    }
    this.viewModelKick = Math.max(0, this.viewModelKick - dt * 6.5);
    this.muzzleFlashTime = Math.max(0, this.muzzleFlashTime - dt * 7.5);
    this.viewModelSway.multiplyScalar(Math.max(0, 1 - dt * 7.5));
    this.playerDamageSoundCooldown = Math.max(0, this.playerDamageSoundCooldown - dt);
    this.enemyShotAudioCooldown = Math.max(0, this.enemyShotAudioCooldown - dt);
    this.playerBloom.update(dt);
    if (this.bufferedWeaponSlot !== null) {
      this.bufferedSlotTimer -= dt;
      if (this.player.alive && this.player.fireCooldown <= 0 && this.player.reloadTimer <= 0) {
        this.selectWeaponSlot(this.player, this.bufferedWeaponSlot);
        this.bufferedWeaponSlot = null;
      } else if (this.bufferedSlotTimer <= 0) {
        this.bufferedWeaponSlot = null;
      }
    }
    if (this.networkClient) {
      this.updateRemoteActorsFromInterpolation();
    } else {
      this.updateStorm(dt);
    }
    this.updateLootVisuals(this.matchTime);
    this.updateShotEffects(dt);
    this.processPlayer(dt);

    if (!this.networkClient) {
      this.updateResourceVisuals();
      const botUpdates = this.botSimulationScheduler.select(
        this.actors,
        this.graphicsQuality,
        (actor) => this.getBotSimulationStep(actor),
        (actor) => this.isHighPriorityBot(actor),
        (actor) => actor === this.player
      );
      for (const { actor, step } of botUpdates) {
        this.processBot(actor, dt * step);
        if (actor.spawnState === 'grounded') {
          this.tryAutoPickup(actor);
        }
      }

      this.updateLowQualityActorRenderBudget();

      for (let actorIndex = 0; actorIndex < this.actors.length; actorIndex += 1) {
        const actor = this.actors[actorIndex];
        if (!actor.alive) {
          continue;
        }

        this.updateActorTimers(actor, dt);
        this.applyStormDamage(actor, dt);
        const shouldRenderActor = this.shouldRenderActor(actor);
        actor.group.visible = shouldRenderActor;
        if (!shouldRenderActor) {
          actor.lastPosition.copy(actor.position);
          continue;
        }

        if (this.shouldUseDetailedActorVisualUpdate(actor, actorIndex)) {
          this.updateActorVisual(actor);
        } else {
          this.syncActorTransformOnly(actor);
        }
        if (actor === this.player) {
          this.tryAutoPickup(actor);
        }
      }

      if (this.graphicsQuality !== 'low' || this.simulationTick % 2 === 0) {
        this.resolveActorSeparation();
      }
    } else {
      if (this.player.alive) {
        this.updateActorTimers(this.player, dt);
        this.tryAutoPickup(this.player);
      }
    }

    this.updateBuildPreview();
    if (!this.networkClient) {
      this.checkMatchEnd();
    }
  }

  private finishLanding(actor: Actor, groundHeight: number): void {
    actor.spawnState = 'grounded';
    actor.spawnTimer = 0;
    actor.spawnProtectionTimer = actor === this.player ? PLAYER_SPAWN_PROTECTION_SECONDS : 0;
    actor.position.y = groundHeight;
    actor.verticalVelocity = 0;
    actor.grounded = true;
    actor.parachuteGroup.visible = false;
    actor.lastPosition.copy(actor.position);

    const playerLanding = actor === this.player;
    const landingDustDistance = this.graphicsQuality === 'low' ? 48 : this.graphicsQuality === 'medium' ? 82 : 130;
    if (playerLanding || (
      this.landingDustEffects.length < this.maxLandingDustEffects &&
      horizontalDistance(actor.position, this.player.position) <= landingDustDistance
    )) {
      this.addLandingDust(actor.position);
    }

    if (actor.ai) {
      actor.ai.state = 'roam';
      // Defer the expensive map search until the bot's normal decision timer.
      // Do not make all 49 bots scan the map in the landing frame.
      actor.ai.destination.copy(actor.position);
      actor.ai.path = [];
      actor.ai.pathIndex = 0;
      actor.ai.decisionTimer = this.getBotDecisionInterval();
      actor.ai.repathTimer = 0;
      actor.ai.senseTimer = 0;
      actor.ai.targetActorId = undefined;
      actor.ai.targetLootId = undefined;
      actor.ai.targetNodeId = undefined;
    }

    if (actor === this.player) {
      this.options.audio?.fortliteLand();
      this.showMessage('Touchdown. Loot fast before the storm starts moving.', 1.8);
    }
  }

  private updateActorSpawnState(actor: Actor, dt: number, steerInput?: THREE.Vector2): boolean {
    if (actor.spawnState === 'grounded') {
      return false;
    }

    actor.spawnTimer = Math.min(PARACHUTE_DURATION, actor.spawnTimer + dt);
    const forward = this.tempVectorD.set(Math.sin(this.cameraYaw), 0, Math.cos(this.cameraYaw));
    const right = this.tempVectorE.set(-forward.z, 0, forward.x);
    if (steerInput && steerInput.lengthSq() > 0.001) {
      actor.dropTarget
        .addScaledVector(forward, steerInput.y * PARACHUTE_STEER_SPEED * dt)
        .addScaledVector(right, steerInput.x * PARACHUTE_STEER_SPEED * dt);
      actor.dropTarget.copy(clampToCircle(actor.dropTarget, WORLD_CENTER, MAP_RADIUS - PLAYER_SPAWN_PADDING - 1));
      actor.dropTarget.y = 0;
    }

    const progress = clamp(actor.spawnTimer / PARACHUTE_DURATION, 0, 1);
    const travelProgress = 1 - Math.pow(1 - progress, 1.15);
    const horizontalPosition = this.tempVectorF.copy(actor.dropStart).lerp(actor.dropTarget, travelProgress);
    const groundHeight = this.sampleGroundHeight(horizontalPosition.x, horizontalPosition.z, SKYDIVE_ALTITUDE + 6);
    actor.position.set(
      horizontalPosition.x,
      THREE.MathUtils.lerp(actor.dropStart.y, groundHeight, progress),
      horizontalPosition.z
    );

    const facingTarget = this.tempVectorG.copy(actor.dropTarget).sub(actor.position).setY(0);
    if (facingTarget.lengthSq() > 0.01) {
      actor.yaw = angleLerp(actor.yaw, Math.atan2(facingTarget.x, facingTarget.z), 0.22);
    }
    actor.verticalVelocity = -((actor.dropStart.y - groundHeight) / PARACHUTE_DURATION);
    actor.grounded = false;

    if (progress >= 1 || actor.position.y <= groundHeight + 0.06) {
      this.finishLanding(actor, groundHeight);
    }

    return true;
  }

  private processPlayer(dt: number): void {
    const actor = this.player;
    if (!actor.alive) {
      this.viewModelMoveBlend = 0;
      const lookSensitivity = 0.0022;
      this.cameraYaw -= this.pendingLookDeltaX * lookSensitivity;
      this.cameraPitch = clamp(this.cameraPitch - this.pendingLookDeltaY * lookSensitivity, -0.65, 0.88);
      this.pendingLookDeltaX = 0;
      this.pendingLookDeltaY = 0;

      if (this.justPressedKeys.has('Space') || this.justPressedMouseButtons.has(0)) {
        this.cycleSpectatorTarget();
      }
      return;
    }

    const lookSensitivity = 0.0022;
    const lookDeltaX = this.pendingLookDeltaX;
    const lookDeltaY = this.pendingLookDeltaY;
    this.cameraYaw -= lookDeltaX * lookSensitivity;
    this.cameraPitch = clamp(this.cameraPitch - lookDeltaY * lookSensitivity, -0.65, 0.88);
    this.pendingLookDeltaX = 0;
    this.pendingLookDeltaY = 0;
    this.viewModelSway.x = clamp(this.viewModelSway.x - lookDeltaX * 0.00016, -0.045, 0.045);
    this.viewModelSway.y = clamp(this.viewModelSway.y + lookDeltaY * 0.00014, -0.038, 0.038);

    const isSprinting = this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
    const moveInput = this.tempMoveInput.set(
      (this.keysDown.has('KeyD') ? 1 : 0) - (this.keysDown.has('KeyA') ? 1 : 0),
      (this.keysDown.has('KeyW') ? 1 : 0) - (this.keysDown.has('KeyS') ? 1 : 0)
    );

    if (moveInput.lengthSq() > 1) {
      moveInput.normalize();
    }

    if (this.networkClient) {
      this.inputSeq += 1;
      const seq = this.predictor.recordInput({
        move: { x: moveInput.x, z: moveInput.y },
        yaw: this.cameraYaw,
        sprint: isSprinting,
        dt
      });
      this.networkClient.send({
        type: 'player_input',
        seq,
        move: { x: moveInput.x, z: moveInput.y },
        yaw: this.cameraYaw,
        pitch: this.cameraPitch,
        sprint: isSprinting,
        jump: this.justPressedKeys.has('Space'),
        ads: this.isFirstPersonView()
      });
    }

    this.handlePlayerLoadoutInput();

    if (this.updateActorSpawnState(actor, dt, moveInput)) {
      actor.yaw = angleLerp(actor.yaw, this.cameraYaw, 0.18);
      this.viewModelMoveBlend = 0;
      return;
    }

    const forward = this.tempVectorD.set(Math.sin(this.cameraYaw), 0, Math.cos(this.cameraYaw));
    const right = this.tempVectorE.set(-forward.z, 0, forward.x);
    const desired = this.tempVectorF.set(0, 0, 0)
      .addScaledVector(forward, moveInput.y)
      .addScaledVector(right, moveInput.x);

    actor.yaw = this.cameraYaw;

    if (desired.lengthSq() > 0.001) {
      desired.normalize();
      const speed = isSprinting ? PLAYER_SPRINT_SPEED : PLAYER_MOVE_SPEED;
      this.viewModelBobTime += dt * (isSprinting ? 12 : 8.5);
      this.viewModelMoveBlend = Math.min(1, this.viewModelMoveBlend + dt * 5);
      this.moveActor(actor, desired.multiplyScalar(speed), dt);
    } else {
      this.viewModelMoveBlend = Math.max(0, this.viewModelMoveBlend - dt * 5.5);
    }

    if (this.justPressedKeys.has('Space') && actor.grounded) {
      actor.verticalVelocity = JUMP_SPEED;
      actor.grounded = false;
    }

    this.applyVerticalMotion(actor, dt);
    const needsAimCameraUpdate =
      (!this.isBuildMode() && this.mouseDown.has(0)) ||
      (this.isBuildMode() && this.justPressedMouseButtons.has(0));
    if (needsAimCameraUpdate) {
      this.updateCamera();
    }

    if (!this.isBuildMode() && actor.inventory.mode === 'weapon' && this.mouseDown.has(0)) {
      this.tryFireWeapon(actor, this.getAimDirection(), true);
    }

    if (!this.isBuildMode() && actor.inventory.mode === 'harvest' && this.mouseDown.has(0) && actor.harvestCooldown <= 0) {
      this.tryHarvest(actor);
    }

    if (this.justPressedKeys.has('KeyR')) {
      if (this.isBuildMode()) {
        this.buildRotation += Math.PI / 2;
      } else {
        this.tryStartReload(actor);
      }
    }

    if (this.isBuildMode() && this.justPressedMouseButtons.has(0)) {
      this.tryPlaceBuild(actor);
    }

  }

  private handlePlayerLoadoutInput(): void {
    const actor = this.player;
    const pickaxePressed = this.justPressedKeys.has('KeyG') || this.justPressedKeys.has('g');
    const requestedWeaponSlot = getRequestedWeaponSlot(this.justPressedKeys);
    const requestedBuildPiece = getRequestedBuildPiece(this.justPressedKeys);

    if (this.justPressedKeys.has('KeyQ') && actor.spawnState !== 'grounded') {
      this.showMessage('Land before entering build mode.', 1.2);
    } else if (this.justPressedKeys.has('KeyQ')) {
      this.buildMode = !this.buildMode;
      this.cancelReload(actor);
      this.showMessage(this.buildMode ? 'Build mode enabled. Choose Z, X, or C.' : 'Build mode disabled.', 1.1);
    }

    if (pickaxePressed) {
      this.buildMode = false;
      actor.inventory.mode = 'harvest';
      this.cancelReload(actor);
      this.showMessage('Pickaxe equipped.', 0.9);
    }

    if (requestedWeaponSlot !== null) {
      this.buildMode = false;
      const definition = WEAPON_DEFINITIONS[requestedWeaponSlot];
      if (actor.fireCooldown > 0 || actor.reloadTimer > 0) {
        this.bufferedWeaponSlot = requestedWeaponSlot;
        this.bufferedSlotTimer = 0.45;
        this.showMessage(`Queued ${definition.name}...`, 0.6);
      } else if (this.selectWeaponSlot(actor, requestedWeaponSlot)) {
        this.bufferedWeaponSlot = null;
        this.showMessage(`${definition.name} equipped.`, 0.9);
      } else {
        this.showMessage(`${definition.name} slot is empty. Walk over one to pick it up.`, 1.4);
      }
    }

    if (requestedBuildPiece && this.isBuildMode()) {
      this.setBuildPieceType(requestedBuildPiece);
      this.showMessage(`${requestedBuildPiece[0].toUpperCase()}${requestedBuildPiece.slice(1)} selected.`, 0.9);
    }

    if (this.wheelDirection !== 0 && !this.isBuildMode()) {
      const ownedSlots = this.getOwnedWeaponSlots(actor);
      if (ownedSlots.length === 0) {
        actor.inventory.mode = 'harvest';
        this.cancelReload(actor);
      } else if (actor.inventory.mode === 'harvest') {
        this.selectWeaponSlot(actor, this.wheelDirection > 0 ? ownedSlots[ownedSlots.length - 1] : ownedSlots[0]);
      } else {
        const currentIndex = ownedSlots.indexOf(actor.inventory.weaponIndex);
        const next = (currentIndex === -1 ? 0 : currentIndex) + (this.wheelDirection > 0 ? 1 : -1);
        if (next < 0 || next >= ownedSlots.length) {
          actor.inventory.mode = 'harvest';
          this.cancelReload(actor);
        } else {
          this.selectWeaponSlot(actor, ownedSlots[next]);
        }
      }
    }
  }

  private processBot(actor: Actor, dt: number): void {
    const brain = actor.ai;
    if (!brain) {
      return;
    }

    if (this.updateActorSpawnState(actor, dt)) {
      return;
    }

    if (!this.shouldUseFullBotLogic(actor)) {
      this.processSimplifiedBot(actor, dt);
      return;
    }

    brain.decisionTimer -= dt;
    brain.repathTimer -= dt;
    brain.senseTimer -= dt;
    brain.strafeTimer -= dt;
    brain.buildCooldown -= dt;
    brain.harvestTimer -= dt;

    if (brain.strafeTimer <= 0) {
      brain.strafeTimer = this.rng.range(0.9, 1.7);
      brain.strafeDirection *= -1;
    }

    let visibleEnemy: Actor | null = null;
    if (brain.senseTimer <= 0 || (brain.state === 'engage' && brain.targetActorId)) {
      brain.senseTimer = this.getBotSenseInterval(brain.state === 'engage');
      visibleEnemy = this.findVisibleEnemy(actor, brain.profile.awarenessRadius);
      if (visibleEnemy) {
        brain.targetActorId = visibleEnemy.id;
        brain.lastSeenTargetPosition = visibleEnemy.position.clone();
        brain.targetMemoryTimer = brain.profile.memoryDuration;
      } else if (brain.targetActorId) {
        brain.targetMemoryTimer -= dt;
        if (brain.targetMemoryTimer <= 0) {
          brain.targetActorId = undefined;
          brain.lastSeenTargetPosition = undefined;
        }
      }
    }

    const trackedEnemy = brain.targetActorId ? this.findActorById(brain.targetActorId) : null;

    if (brain.decisionTimer <= 0) {
      brain.decisionTimer = brain.profile.reactionTime;
      this.rethinkBotState(actor, visibleEnemy ?? (trackedEnemy && trackedEnemy.alive && !this.areTeammates(actor, trackedEnemy) ? trackedEnemy : null));
    }

    // Retreat state
    if (brain.state === 'retreat') {
      brain.retreatTimer -= dt;
      const threat = brain.targetActorId ? this.findActorById(brain.targetActorId) : null;
      if (threat && threat.alive) {
        const awayDir = actor.position.clone().sub(threat.position).setY(0);
        if (awayDir.lengthSq() > 0.01) {
          awayDir.normalize();
        } else {
          awayDir.set(1, 0, 0);
        }
        const retreatDest = actor.position.clone().addScaledVector(awayDir, 16);
        this.followBotDestination(actor, retreatDest, dt, true);
        actor.yaw = angleLerp(actor.yaw, Math.atan2(awayDir.x, awayDir.z), 0.2);
      } else {
        const safeDest = this.getSafeZoneDestination(actor.position);
        this.followBotDestination(actor, safeDest, dt, true);
      }

      if (!visibleEnemy && actor.health < actor.maxHealth * 0.85) {
        brain.state = 'heal';
        brain.healTimer = 2.8;
      } else if (brain.retreatTimer <= 0) {
        brain.state = 'roam';
      }

      this.applyVerticalMotion(actor, dt);
      return;
    }

    // Heal state
    if (brain.state === 'heal') {
      if (visibleEnemy) {
        brain.state = 'engage';
        brain.targetActorId = visibleEnemy.id;
      } else {
        brain.healTimer -= dt;
        if (brain.healTimer <= 0) {
          actor.health = Math.min(actor.maxHealth, actor.health + 45);
          brain.state = 'roam';
        }
      }
      this.applyVerticalMotion(actor, dt);
      return;
    }

    if (brain.state === 'engage' && brain.targetActorId) {
      const target = this.findActorById(brain.targetActorId);
      if (!target || !target.alive || this.areTeammates(actor, target)) {
        brain.state = 'roam';
      } else {
        this.runBotCombat(actor, target, dt);
        this.applyVerticalMotion(actor, dt);
        return;
      }
    }

    if (brain.state === 'harvest' && brain.targetNodeId) {
      const node = this.resourceNodes.find((entry) => entry.id === brain.targetNodeId);
      if (!node) {
        brain.state = 'roam';
      } else {
        this.followBotDestination(actor, node.position, dt, false);
        if (horizontalDistance(actor.position, node.position) < 2.8) {
          actor.yaw = angleLerp(actor.yaw, Math.atan2(node.position.x - actor.position.x, node.position.z - actor.position.z), 0.25);
          if (brain.harvestTimer <= 0) {
            brain.harvestTimer = 0.9;
            this.harvestNode(actor, node);
          }
        }
        this.applyVerticalMotion(actor, dt);
        return;
      }
    }

    if (brain.state === 'seekLoot' && brain.targetLootId) {
      const loot = this.loot.find((entry) => entry.id === brain.targetLootId);
      if (!loot) {
        brain.state = 'roam';
      } else {
        this.followBotDestination(actor, loot.position, dt, true);
        this.applyVerticalMotion(actor, dt);
        return;
      }
    }

    const destination = brain.state === 'seekSafeZone'
      ? this.getSafeZoneDestination(actor.position)
      : brain.destination;

    this.followBotDestination(actor, destination, dt, brain.state !== 'roam');
    this.applyVerticalMotion(actor, dt);
  }

  private processSimplifiedBot(actor: Actor, dt: number): void {
    const brain = actor.ai!;
    brain.decisionTimer -= dt;
    brain.repathTimer = 0;
    brain.senseTimer = 0;
    brain.strafeTimer = Math.max(0, brain.strafeTimer - dt);
    brain.buildCooldown = Math.max(0, brain.buildCooldown - dt);
    brain.harvestTimer = Math.max(0, brain.harvestTimer - dt);
    brain.targetActorId = undefined;
    brain.targetLootId = undefined;
    brain.targetNodeId = undefined;
    brain.path = [];
    brain.pathIndex = 0;

    const shouldRotate = this.shouldRotateToSafeZone(actor.position);
    if (shouldRotate) {
      brain.state = 'seekSafeZone';
      brain.destination.copy(this.getSafeZoneDestination(actor.position));
    } else if (brain.decisionTimer <= 0 || horizontalDistance(actor.position, brain.destination) < 8) {
      brain.decisionTimer = this.getSimplifiedBotDecisionInterval();
      brain.state = 'roam';
      brain.destination.copy(this.getSimplifiedRoamDestination(actor.position));
    }

    actor.inventory.mode = this.hasUsableWeapon(actor) ? 'weapon' : 'harvest';
    this.followBotDestination(actor, brain.destination, dt, shouldRotate || this.hasUsableWeapon(actor));
    this.applyVerticalMotion(actor, dt);
  }

  private rethinkBotState(actor: Actor, visibleEnemy: Actor | null): void {
    const brain = actor.ai!;
    const shouldRotate = this.shouldRotateToSafeZone(actor.position);
    const armed = this.hasUsableWeapon(actor);
    const lowMaterials = this.totalMaterials(actor.inventory.materials) < 44;
    const node = lowMaterials ? this.findNearestResource(actor.position, 32) : null;
    const urgentHeal = actor.health < actor.maxHealth * 0.42;
    const desiredLoot = this.findBestLootForActor(actor, actor.health < actor.maxHealth * 0.75 ? 56 : 42);

    if (shouldRotate) {
      brain.state = 'seekSafeZone';
      brain.destination.copy(this.getSafeZoneDestination(actor.position));
      return;
    }

    const totalAmmo = this.getActorTotalAmmo(actor);
    if (shouldBotRetreat(actor.health, actor.maxHealth, totalAmmo, brain.profile.aggression)) {
      brain.state = 'retreat';
      brain.retreatTimer = 3.5;
      return;
    }

    if (visibleEnemy && armed && !urgentHeal) {
      brain.state = 'engage';
      brain.targetActorId = visibleEnemy.id;
      return;
    }

    if ((!armed || desiredLoot) && desiredLoot) {
      brain.state = 'seekLoot';
      brain.targetLootId = desiredLoot.id;
      brain.destination.copy(desiredLoot.position);
      return;
    }

    if (node && this.rng.next() > 0.3) {
      brain.state = 'harvest';
      brain.targetNodeId = node.id;
      brain.destination.copy(node.position);
      return;
    }

    brain.state = 'roam';
    brain.targetLootId = undefined;
    brain.targetNodeId = undefined;
    brain.destination.copy(this.findFreePoint(MAP_RADIUS - 12, 5));
  }

  private runBotCombat(actor: Actor, target: Actor, dt: number): void {
    const brain = actor.ai!;
    const toTarget = this.tempVectorA.copy(target.position).sub(actor.position);
    const distance = Math.max(0.001, horizontalDistance(actor.position, target.position));
    const desiredDirection = this.tempVectorB.set(toTarget.x, 0, toTarget.z).normalize();
    const weapon = this.chooseBestWeapon(actor, distance);
    const optimalDistance = weapon?.definition.id === 'auto-shotgun' ? 10 : weapon?.definition.id === 'tactical-smg' ? 17 : 25;
    const strafe = this.tempVectorC.set(-desiredDirection.z, 0, desiredDirection.x).multiplyScalar(brain.strafeDirection);
    const move = this.botMoveVector.set(0, 0, 0);
    const stormPressure = this.getStormPressure(actor.position);
    const hasSight = this.shouldUsePreciseBotSight(actor, target)
      ? this.hasLineOfSight(actor, target)
      : distance < 28;

    if (distance > optimalDistance + 6) {
      move.addScaledVector(desiredDirection, hasSight ? 1 : 1.18);
    } else if (distance < optimalDistance - 4) {
      move.addScaledVector(desiredDirection, -1.02);
    } else if (!hasSight) {
      move.addScaledVector(desiredDirection, 0.62);
    }
    move.addScaledVector(strafe, hasSight ? 0.54 : 0.26);

    if (distance < 8) {
      move.addScaledVector(strafe, 0.2);
    }

    if (stormPressure > 0.1 || this.shouldRotateToSafeZone(actor.position)) {
      const safeVector = this.botSafeVector.copy(this.getSafeZoneDestination(actor.position)).sub(actor.position);
      safeVector.y = 0;
      if (safeVector.lengthSq() > 0.01) {
        move.addScaledVector(safeVector.normalize(), THREE.MathUtils.lerp(0.35, 1.15, stormPressure));
      }
    }

    if (move.lengthSq() > 0.01) {
      move.normalize();
      this.moveActor(actor, move.multiplyScalar(distance > optimalDistance ? BOT_SPRINT_SPEED : BOT_MOVE_SPEED), dt);
    }

    const desiredYaw = Math.atan2(target.position.x - actor.position.x, target.position.z - actor.position.z);
    let yawDiff = desiredYaw - actor.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const maxTurn = brain.profile.turnRate * dt;
    actor.yaw += clamp(yawDiff, -maxTurn, maxTurn);

    this.tryBotCombatBuild(actor, brain, desiredDirection, distance, hasSight);

    if (weapon) {
      actor.inventory.mode = 'weapon';
      actor.inventory.weaponIndex = this.getWeaponSlotIndexById(weapon.definition.id);

      if (brain.burstCooldownTimer > 0) {
        brain.burstCooldownTimer -= dt;
      } else if (distance <= weapon.definition.range * 0.95 && hasSight) {
        if (brain.burstShotsRemaining <= 0) {
          brain.burstShotsRemaining = Math.floor(this.rng.range(brain.profile.burstMinShots, brain.profile.burstMaxShots + 1));
        }

        const aimJitter = brain.profile.aimError * distance;
        const aimTarget = this.botAimTarget.copy(target.position).set(
          target.position.x + this.rng.range(-aimJitter, aimJitter),
          target.position.y + this.rng.range(1.14, 1.68),
          target.position.z + this.rng.range(-aimJitter, aimJitter)
        );
        const aimOrigin = this.botAimOrigin.copy(actor.position);
        aimOrigin.y += PLAYER_EYE_HEIGHT;
        const direction = aimTarget.sub(aimOrigin).normalize();
        this.tryFireWeapon(actor, direction, false);

        brain.burstShotsRemaining -= 1;
        if (brain.burstShotsRemaining <= 0) {
          brain.burstCooldownTimer = brain.profile.burstCooldown;
        }
      } else if (weapon.magAmmo <= 0) {
        this.tryStartReload(actor);
      }
    }
  }

  private chooseBestWeapon(actor: Actor, distance: number): WeaponInstance | null {
    let best: WeaponInstance | null = null;
    let bestScore = -Infinity;

    for (const weapon of actor.inventory.weapons) {
      const reserve = actor.inventory.ammo[weapon.definition.ammoType];
      const totalAmmo = reserve + weapon.magAmmo;
      if (totalAmmo <= 0) {
        continue;
      }

      const rangePreference = clamp(1 - Math.abs(distance - weapon.definition.range * 0.35) / Math.max(14, weapon.definition.range * 0.7), 0.2, 1.2);
      const score = this.weaponScore(weapon.definition) * rangePreference;
      if (score > bestScore) {
        bestScore = score;
        best = weapon;
      }
    }

    return best;
  }

  private followBotDestination(actor: Actor, destination: THREE.Vector3, dt: number, sprint: boolean): void {
    const brain = actor.ai!;
    const directDistance = horizontalDistance(actor.position, destination);
    const usePathfinding = this.shouldUseBotPathfinding(actor, directDistance);
    if (usePathfinding) {
      const needsPath = brain.path.length === 0 || brain.repathTimer <= 0 || horizontalDistance(brain.destination, destination) > 5;
      if (needsPath) {
        brain.destination.copy(destination);
        brain.path = this.pathfinder.findPath(actor.position, destination);
        brain.pathIndex = brain.path.length > 1 ? 1 : 0;
        brain.repathTimer = this.getBotRepathInterval();
      }
    } else {
      brain.destination.copy(destination);
      brain.path = [];
      brain.pathIndex = 0;
    }

    let moveTarget = destination;
    if (usePathfinding && brain.path.length > 0 && brain.pathIndex < brain.path.length) {
      moveTarget = brain.path[brain.pathIndex];
      if (horizontalDistance(actor.position, moveTarget) < 1.4) {
        brain.pathIndex = Math.min(brain.pathIndex + 1, brain.path.length - 1);
        moveTarget = brain.path[brain.pathIndex];
      }
    }

    const direction = this.tempVectorA.copy(moveTarget).sub(actor.position);
    direction.y = 0;
    if (direction.lengthSq() > 0.01) {
      direction.normalize();
      actor.yaw = angleLerp(actor.yaw, Math.atan2(direction.x, direction.z), 0.22);
      const speed = sprint ? BOT_SPRINT_SPEED : BOT_MOVE_SPEED;
      this.moveActor(actor, direction.multiplyScalar(speed), dt);
    }
  }

  private updateActorTimers(actor: Actor, dt: number): void {
    actor.fireCooldown = Math.max(0, actor.fireCooldown - dt);
    actor.harvestCooldown = Math.max(0, actor.harvestCooldown - dt);
    actor.spawnProtectionTimer = Math.max(0, actor.spawnProtectionTimer - dt);

    if (actor.reloadTimer > 0) {
      actor.reloadTimer = Math.max(0, actor.reloadTimer - dt);
      if (actor.reloadTimer === 0) {
        this.finishReload(actor);
      }
    }

    // Spatial Footstep Cadence Audio
    if (actor === this.player && actor.spawnState === 'grounded') {
      const moving = actor.moveBlend > 0.15;
      if (moving) {
        const isSprinting = (this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight')) || actor.moveBlend > 0.65;
        this.playerFootstepTimer += dt;
        const interval = isSprinting ? 0.25 : 0.38;
        if (this.playerFootstepTimer >= interval) {
          this.playerFootstepTimer = 0;
          this.options.audio?.fortliteFootstep(isSprinting, false);
        }
      } else {
        this.playerFootstepTimer = 0.15;
      }
    } else if (actor !== this.player && actor.spawnState === 'grounded' && this.player && this.player.alive) {
      const dx = actor.position.x - this.player.position.x;
      const dz = actor.position.z - this.player.position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 22 * 22) {
        const moving = actor.moveBlend > 0.15;
        if (moving) {
          const isSprinting = actor.moveBlend > 0.65;
          this.enemyFootstepTimer += dt;
          const interval = isSprinting ? 0.26 : 0.40;
          if (this.enemyFootstepTimer >= interval) {
            this.enemyFootstepTimer = 0;
            this.options.audio?.fortliteFootstep(isSprinting, true);
          }
        }
      }
    }
  }

  private applyStormDamage(actor: Actor, dt: number): void {
    if (!this.isStormActive() || actor.spawnState !== 'grounded' || !this.isOutsideStorm(actor.position)) {
      return;
    }

    this.applyDamage(actor, this.storm.currentDamagePerSecond * dt, null, 'storm');
  }

  private updateLootVisuals(time: number): void {
    if (this.graphicsQuality === 'low' && this.simulationTick % 2 !== 0) {
      return;
    }

    const lootRenderDistance = this.getLootRenderDistance();
    const lootRenderDistanceSquared = lootRenderDistance * lootRenderDistance;
    for (const pickup of this.loot) {
      const dx = pickup.position.x - this.player.position.x;
      const dz = pickup.position.z - this.player.position.z;
      if (
        (lootRenderDistance !== Infinity && (dx * dx) + (dz * dz) > lootRenderDistanceSquared) ||
        !this.isLowQualityWorldPositionVisible(pickup.position, lootRenderDistance)
      ) {
        pickup.mesh.visible = false;
        continue;
      }

      pickup.mesh.visible = true;
      pickup.mesh.position.set(
        pickup.position.x,
        pickup.position.y + 0.35 + Math.sin(time * 1.8 + pickup.bobOffset) * 0.22,
        pickup.position.z
      );
      pickup.mesh.rotation.y += 0.01;
    }
  }

  private tryBotCombatBuild(actor: Actor, brain: BotBrain, desiredDirection: THREE.Vector3, distance: number, hasLineOfSight: boolean): void {
    if (!this.shouldAllowBotBuilding(actor)) {
      return;
    }

    if (brain.buildCooldown > 0 || this.totalMaterials(actor.inventory.materials) < BUILD_COST) {
      return;
    }

    const wallYaw = Math.atan2(-desiredDirection.x, -desiredDirection.z);
    const materialsBefore = this.totalMaterials(actor.inventory.materials);
    let built = false;

    if (!hasLineOfSight || actor.health < 72 || (distance < 18 && this.rng.next() > 0.76)) {
      const wallPoint = actor.position.clone().addScaledVector(desiredDirection, 2.4);
      this.tryPlaceBuild(actor, 'wall', wallPoint, wallYaw);
      built = this.totalMaterials(actor.inventory.materials) < materialsBefore;
    }

    const materialsAfterWall = this.totalMaterials(actor.inventory.materials);
    if (built && materialsAfterWall >= BUILD_COST && distance > 10 && distance < 24 && this.rng.next() > 0.38) {
      const rampPoint = actor.position.clone().addScaledVector(desiredDirection, 0.8);
      this.tryPlaceBuild(actor, 'ramp', rampPoint, wallYaw);
    } else if (!built && materialsBefore >= BUILD_COST * 2 && distance > 12 && distance < 28 && this.rng.next() > 0.82) {
      const rampPoint = actor.position.clone().addScaledVector(desiredDirection, 1.4);
      this.tryPlaceBuild(actor, 'ramp', rampPoint, wallYaw);
      built = this.totalMaterials(actor.inventory.materials) < materialsBefore;
    }

    if (built) {
      brain.buildCooldown = this.rng.range(2.4, 4.8);
    }
  }

  private updateShotEffects(dt: number): void {
    for (let i = this.shotEffects.length - 1; i >= 0; i -= 1) {
      const effect = this.shotEffects[i];
      effect.timeRemaining -= dt;

      if (effect.timeRemaining <= 0) {
        this.effectsGroup.remove(effect.group);
        this.disposeObject(effect.group);
        this.shotEffects.splice(i, 1);
        continue;
      }

      const alpha = effect.timeRemaining / effect.duration;
      effect.lineMaterial.opacity = alpha * 0.9;
      effect.sparkMaterial.opacity = alpha;
    }

    for (let i = this.landingDustEffects.length - 1; i >= 0; i -= 1) {
      const dust = this.landingDustEffects[i];
      if (updateLandingDust(dust, dt)) {
        this.effectsGroup.remove(dust.mesh);
        disposeLandingDust(dust);
        this.landingDustEffects.splice(i, 1);
      }
    }

    for (let i = this.buildAnimations.length - 1; i >= 0; i -= 1) {
      if (updateBuildPlaceAnimation(this.buildAnimations[i], dt)) {
        this.buildAnimations.splice(i, 1);
      }
    }
  }

  private updateStorm(dt: number): void {
    if (!this.isStormActive()) {
      this.storm.currentDamagePerSecond = 0;
      this.updateStormVisuals();
      return;
    }

    if (this.storm.mode === 'done') {
      this.updateStormVisuals();
      return;
    }

    const phase = STORM_PHASES[Math.min(this.storm.phaseIndex, STORM_PHASES.length - 1)];
    this.storm.currentDamagePerSecond = phase.damagePerSecond;
    this.storm.timer += dt;

    if (this.storm.mode === 'pause') {
      if (this.storm.timer >= phase.pauseDuration) {
        this.storm.mode = 'shrink';
        this.options.audio?.fortliteStormWarning();
        this.storm.timer = 0;
        this.storm.startRadius = this.storm.currentRadius;
        this.storm.startCenter.copy(this.storm.currentCenter);
      }
    } else if (this.storm.mode === 'shrink') {
      const t = clamp(this.storm.timer / phase.shrinkDuration, 0, 1);
      this.storm.currentRadius = THREE.MathUtils.lerp(this.storm.startRadius, this.storm.targetRadius, t);
      this.storm.currentCenter.lerpVectors(this.storm.startCenter, this.storm.targetCenter, t);

      if (t >= 1) {
        this.storm.phaseIndex += 1;
        this.storm.timer = 0;
        this.storm.currentRadius = this.storm.targetRadius;
        this.storm.currentCenter.copy(this.storm.targetCenter);

        if (this.storm.phaseIndex >= STORM_PHASES.length) {
          this.storm.mode = 'done';
        } else {
          this.storm.mode = 'pause';
          this.prepareNextStormTarget();
        }
      }
    }

    this.updateStormVisuals();
  }

  private prepareNextStormTarget(): void {
    if (this.storm.phaseIndex >= STORM_PHASES.length) {
      this.storm.targetCenter.copy(this.storm.currentCenter);
      this.storm.targetRadius = this.storm.currentRadius;
      return;
    }

    const phase = STORM_PHASES[this.storm.phaseIndex];
    const maxOffset = Math.max(0, this.storm.currentRadius - phase.targetRadius - 6);
    const offset = randomPointInCircle(this.rng, maxOffset);
    const candidate = this.storm.currentCenter.clone().add(offset);
    const clamped = clampToCircle(candidate, WORLD_CENTER, MAP_RADIUS - phase.targetRadius - 4);
    this.storm.targetCenter.copy(clamped);
    this.storm.targetRadius = phase.targetRadius;
  }

  private updateStormVisuals(): void {
    if (!this.stormWall || !this.safeZoneRing || !this.safeZoneDisc) {
      return;
    }

    this.stormWall.position.set(this.storm.currentCenter.x, 9, this.storm.currentCenter.z);
    this.stormWall.scale.set(this.storm.currentRadius, 1, this.storm.currentRadius);

    this.safeZoneRing.position.set(this.storm.targetCenter.x, 0.05, this.storm.targetCenter.z);
    this.safeZoneRing.scale.set(this.storm.targetRadius, this.storm.targetRadius, this.storm.targetRadius);

    this.safeZoneDisc.position.set(this.storm.targetCenter.x, 0.03, this.storm.targetCenter.z);
    this.safeZoneDisc.scale.set(this.storm.targetRadius, this.storm.targetRadius, this.storm.targetRadius);
  }

  private tryFireWeapon(actor: Actor, direction: THREE.Vector3, playerOwned: boolean): void {
    if (actor.fireCooldown > 0 || actor.reloadTimer > 0) {
      return;
    }

    const weapon = this.getEquippedWeapon(actor);
    if (!weapon) {
      return;
    }

    if (weapon.magAmmo <= 0) {
      this.tryStartReload(actor);
      return;
    }

    weapon.magAmmo -= 1;
    actor.fireCooldown = weapon.definition.fireInterval;

    if (playerOwned) {
      this.viewModelKick = Math.min(0.22, this.viewModelKick + (weapon.definition.id === 'auto-shotgun' ? 0.18 : 0.1));
      this.muzzleFlashTime = 0.14;
      this.playerBloom.addBloom(weapon.definition.bloomPerShot ?? 0.005, weapon.definition.maxBloom ?? 0.03);
      this.telemetry.recordShot(weapon.definition.id);
      this.options.audio?.fortliteFire(weapon.definition.id);

      if (this.networkClient) {
        const eyePos = this.camera.position;
        this.networkClient.send({
          type: 'fire_weapon',
          weaponId: weapon.definition.id,
          origin: [eyePos.x, eyePos.y, eyePos.z],
          direction: [direction.x, direction.y, direction.z],
          clientTime: Date.now()
        });
      }
    } else {
      if (
        this.player &&
        this.player.alive &&
        horizontalDistance(actor.position, this.player.position) < 75 &&
        this.enemyShotAudioCooldown <= 0
      ) {
        this.options.audio?.fortliteFire(weapon.definition.id);
        this.enemyShotAudioCooldown = this.graphicsQuality === 'low'
          ? 0.075
          : this.graphicsQuality === 'medium'
            ? 0.05
            : 0.03;
      }
    }

    const origin = actor.kind === 'player'
      ? this.tempVectorD.copy(this.camera.position)
      : this.tempVectorD.copy(actor.position).setY(actor.position.y + PLAYER_EYE_HEIGHT);
    const renderShotEffects = this.shouldRenderShotEffects(actor);
    const visualOrigin = renderShotEffects ? this.getShotVisualOrigin(actor) : null;

    const spreadBloom = playerOwned ? this.playerBloom.bloom : (actor.ai?.profile.aimError ?? 0);
    const effectiveSpread = weapon.definition.spread + spreadBloom;

    for (let pellet = 0; pellet < weapon.definition.pellets; pellet += 1) {
      const shotDirection = this.applyWeaponSpread(direction, effectiveSpread, playerOwned);

      const impactPoint = this.tempVectorE.copy(origin).addScaledVector(shotDirection, weapon.definition.range);

      // Bot fire uses the collision index and a lightweight actor capsule test.
      // The player still gets the precise Three.js raycast path; doing that
      // recursively for every AI pellet was the largest sustained tick spike.
      if (!playerOwned) {
        this.resolveBotShot(actor, origin, shotDirection, weapon, impactPoint);
        if (renderShotEffects && visualOrigin) {
          this.createShotEffect(visualOrigin, impactPoint, weapon.definition.color);
        }
        continue;
      }

      this.raycaster.set(origin, shotDirection);
      this.raycaster.far = weapon.definition.range;
      const hits = this.raycaster.intersectObjects(this.raycastTargets, true);

      for (const hit of hits) {
        const kind = hit.object.userData.kind as string | undefined;
        const ref = hit.object.userData.ref as Actor | BuildPiece | null | undefined;

        if (!kind) {
          continue;
        }

        if (!ref) {
          if (kind === 'static' || kind === 'resource') {
            impactPoint.copy(hit.point);
            break;
          }
          continue;
        }

        if (kind === 'actor') {
          const target = ref as Actor;
          if (!target.alive || target.id === actor.id || this.areTeammates(actor, target)) {
            continue;
          }
          impactPoint.copy(hit.point);
          const distance = origin.distanceTo(hit.point);
          let damage = calculateDamageWithFalloff(weapon.definition, distance);
          const isCritical = (hit.point.y - target.position.y) > 1.32;
          if (isCritical) {
            damage = Math.round(damage * 1.5);
          }
          if (playerOwned) {
            this.telemetry.recordHit(weapon.definition.id, damage);
            this.hud.showHitMarker(isCritical);
            if (isCritical) {
              this.options.audio?.fortliteCriticalHit();
            } else {
              this.options.audio?.hit();
            }
          }
          this.applyDamage(target, damage, actor, 'weapon', isCritical);
          break;
        }

        if (kind === 'build') {
          impactPoint.copy(hit.point);
          this.damageBuildPiece(ref as BuildPiece, weapon.definition.damage);
          break;
        }

        if (kind === 'resource') {
          impactPoint.copy(hit.point);
          break;
        }
      }

      if (renderShotEffects && visualOrigin) {
        this.createShotEffect(visualOrigin, impactPoint, weapon.definition.color);
      }
    }
  }

  private resolveBotShot(
    actor: Actor,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    weapon: WeaponInstance,
    impactPoint: THREE.Vector3
  ): void {
    impactPoint.copy(origin).addScaledVector(direction, weapon.definition.range);
    let closestTarget: Actor | null = null;
    let closestDistance = weapon.definition.range;
    let closestHitY = 0;
    const hitRadius = ACTOR_RADIUS + 0.28;
    const hitRadiusSquared = hitRadius * hitRadius;

    for (const target of this.actors) {
      if (
        !target.alive ||
        target.spawnState !== 'grounded' ||
        target.id === actor.id ||
        this.areTeammates(actor, target)
      ) {
        continue;
      }

      const targetCenterX = target.position.x;
      const targetCenterY = target.position.y + 1.35;
      const targetCenterZ = target.position.z;
      const offsetX = targetCenterX - origin.x;
      const offsetY = targetCenterY - origin.y;
      const offsetZ = targetCenterZ - origin.z;
      const projectedDistance = (offsetX * direction.x) + (offsetY * direction.y) + (offsetZ * direction.z);
      if (projectedDistance <= 0 || projectedDistance >= closestDistance) {
        continue;
      }

      const hitX = origin.x + direction.x * projectedDistance;
      const hitY = origin.y + direction.y * projectedDistance;
      const hitZ = origin.z + direction.z * projectedDistance;
      const clampedTargetY = clamp(hitY, target.position.y + 0.25, target.position.y + 2.55);
      const deltaX = targetCenterX - hitX;
      const deltaY = clampedTargetY - hitY;
      const deltaZ = targetCenterZ - hitZ;
      if ((deltaX * deltaX) + (deltaY * deltaY) + (deltaZ * deltaZ) > hitRadiusSquared) {
        continue;
      }

      if (!this.hasCheapLineOfSight(actor, target)) {
        continue;
      }

      closestTarget = target;
      closestDistance = projectedDistance;
      closestHitY = hitY;
    }

    if (!closestTarget) {
      return;
    }

    let damage = calculateDamageWithFalloff(weapon.definition, closestDistance);
    const isCritical = (closestHitY - closestTarget.position.y) > 1.32;
    if (isCritical) {
      damage = Math.round(damage * 1.5);
    }
    this.applyDamage(closestTarget, damage, actor, 'weapon', isCritical);
  }

  private tryStartReload(actor: Actor): void {
    const weapon = this.getEquippedWeapon(actor);
    if (!weapon || actor.reloadTimer > 0) {
      return;
    }

    const reserve = actor.inventory.ammo[weapon.definition.ammoType];
    if (reserve <= 0 || weapon.magAmmo >= weapon.definition.magSize) {
      return;
    }

    actor.reloadTimer = weapon.definition.reloadDuration;
    actor.reloadWeaponId = weapon.definition.id;
    if (actor.kind === 'player') {
      this.showMessage(`Reloading ${weapon.definition.name}...`, 1.1);
    }
  }

  private finishReload(actor: Actor): void {
    const reloadWeaponId = actor.reloadWeaponId;
    actor.reloadWeaponId = null;
    const weapon = reloadWeaponId
      ? actor.inventory.weapons.find((entry) => entry.definition.id === reloadWeaponId) ?? null
      : null;
    if (!weapon) {
      return;
    }

    const reserve = actor.inventory.ammo[weapon.definition.ammoType];
    if (reserve <= 0) {
      return;
    }

    const needed = weapon.definition.magSize - weapon.magAmmo;
    const moved = Math.min(needed, reserve);
    weapon.magAmmo += moved;
    actor.inventory.ammo[weapon.definition.ammoType] -= moved;
  }

  private tryHarvest(actor: Actor): void {
    const target = this.findHarvestTarget(actor);
    if (!target) {
      if (actor.kind === 'player') {
        this.showMessage('No harvest target in range.', 1);
      }
      return;
    }

    actor.harvestCooldown = 0.55;
    if (actor.kind === 'player') {
      this.viewModelKick = Math.min(0.16, this.viewModelKick + 0.08);
    }
    if (target.kind === 'resource') {
      this.harvestNode(actor, target.node);
      return;
    }

    this.harvestBuildPiece(actor, target.piece);
  }

  private harvestNode(actor: Actor, node: ResourceNode): void {
    const amount = Math.min(node.yieldPerHit, node.totalYield);
    node.health -= 25;
    node.totalYield -= amount;
    actor.inventory.materials[node.materialType] += amount;

    if (actor.kind === 'player') {
      this.options.audio?.fortliteHarvest();
      this.showMessage(`+${amount} ${MATERIAL_DISPLAY_NAMES[node.materialType]}`, 1.2);
    }

    const scale = clamp(node.health / 120, 0.55, 1);
    node.mesh.scale.setScalar(scale);

    if (node.health <= 0 || node.totalYield <= 0) {
      this.destroyResourceNode(node);
    }
  }

  private destroyResourceNode(node: ResourceNode): void {
    this.resourceNodes = this.resourceNodes.filter((entry) => entry.id !== node.id);
    this.environmentGroup.remove(node.mesh);
    this.removeRaycastTarget(node.mesh);
    this.removeCameraObstacle(node.mesh);
    this.disposeObject(node.mesh);
    this.refreshNavigation();
  }

  private harvestBuildPiece(actor: Actor, piece: BuildPiece): void {
    this.damageBuildPiece(piece, PICKAXE_STRUCTURE_DAMAGE);

    if (actor.kind === 'player') {
      this.options.audio?.fortliteHarvest();
      this.showMessage('Build piece damaged.', 0.9);
    }
  }

  private tryPlaceBuild(actor: Actor, forcedType?: BuildPieceType, forcedWorldPosition?: THREE.Vector3, forcedYaw?: number): void {
    const pieceType = forcedType ?? this.selectedBuildPiece;
    const materialType = this.getAvailableBuildMaterial(actor);
    if (!materialType) {
      if (actor.kind === 'player') {
        this.showMessage('Need 20 materials to build.', 1.3);
      }
      return;
    }

    const placement = this.computeBuildPlacement(actor, pieceType, forcedWorldPosition, forcedYaw);
    if (!placement.valid) {
      if (actor.kind === 'player') {
        this.showMessage('Cannot place a build there.', 1.2);
      }
      return;
    }

    actor.inventory.materials[materialType] -= BUILD_COST;
    const piece = this.addBuildPiece(pieceType, materialType, placement.position, placement.yaw);
    if (actor.kind === 'player') {
      this.options.audio?.fortliteBuild();
      this.showMessage(`${pieceType[0].toUpperCase()}${pieceType.slice(1)} placed.`, 1);

      if (this.networkClient) {
        this.networkClient.send({
          type: 'place_build',
          pieceType,
          position: [placement.position.x, placement.position.y, placement.position.z],
          yaw: placement.yaw
        });
      }
    }

    if (piece.obstacle) {
      this.refreshNavigation();
    }
  }

  private addBuildPiece(pieceType: BuildPieceType, materialType: MaterialType, position: THREE.Vector3, yaw: number, customId?: string): BuildPiece {
    const mesh = this.createBuildMesh(pieceType, getBuildMaterialColor(materialType), false);
    mesh.position.copy(position);
    mesh.rotation.y = yaw;
    this.buildGroup.add(mesh);

    const piece: BuildPiece = {
      id: customId ?? `build-${this.buildPieces.length}`,
      pieceType,
      materialType,
      mesh,
      position: position.clone(),
      yaw,
      health: pieceType === 'wall' ? 220 : 180,
      obstacle: pieceType === 'wall' ? this.makeWallObstacle(position, yaw, mesh) : undefined
    };

    mesh.userData.kind = 'build';
    mesh.userData.ref = piece;
    this.buildPieces.push(piece);
    this.buildAnimations.push(createBuildPlaceAnimation(mesh));
    this.raycastTargets.push(mesh);
    this.cameraObstacles.push(mesh);
    return piece;
  }

  private damageBuildPiece(piece: BuildPiece, amount: number): void {
    piece.health -= amount;
    piece.mesh.scale.setScalar(clamp(piece.health / 220, 0.65, 1));

    if (piece.health > 0) {
      return;
    }

    this.addLandingDust(piece.position, 0.7);
    this.options.audio?.fortliteHarvest();

    this.buildPieces = this.buildPieces.filter((entry) => entry.id !== piece.id);
    this.buildGroup.remove(piece.mesh);
    this.removeRaycastTarget(piece.mesh);
    this.removeCameraObstacle(piece.mesh);
    this.disposeObject(piece.mesh);
    if (piece.obstacle) {
      this.refreshNavigation();
    }
  }

  private updateBuildPreview(): void {
    if (!this.previewMesh) {
      return;
    }

    if (!this.player.alive || !this.isBuildMode()) {
      this.previewMesh.visible = false;
      this.buildPlacementValid = false;
      return;
    }

    const placement = this.computeBuildPlacement(this.player, this.selectedBuildPiece);

    if (this.previewMesh.userData.pieceType !== this.selectedBuildPiece) {
      this.ensurePreviewMesh();
    }

    if (!this.previewMesh) {
      return;
    }

    this.previewMesh.visible = true;
    this.previewMesh.position.copy(placement.position);
    this.previewMesh.rotation.set(0, placement.yaw, 0);
    this.buildPlacementValid = placement.valid;
    const material = this.previewMesh.material as THREE.MeshStandardMaterial;
    material.color.setHex(placement.valid ? 0x7be0f6 : 0xff5a67);
    material.emissive.setHex(placement.valid ? 0x123843 : 0x4a0c12);
    material.opacity = placement.valid ? 0.45 : 0.34;
  }

  private computeBuildPlacement(actor: Actor, pieceType: BuildPieceType, forcedWorldPosition?: THREE.Vector3, forcedYaw?: number): { position: THREE.Vector3; yaw: number; valid: boolean } {
    const forward = yawToDirection(this.cameraYaw);
    const aimTarget = forcedWorldPosition
      ? { position: forcedWorldPosition.clone(), piece: null }
      : this.getBuildAimTarget(actor, forward);
    const placeTarget = aimTarget.position;

    let snappedX = snap(placeTarget.x, BUILD_GRID_SIZE);
    let snappedZ = snap(placeTarget.z, BUILD_GRID_SIZE);
    let supportY = this.sampleGroundHeight(snappedX, snappedZ, actor.position.y + 6);
    const baseYaw = forcedYaw ?? Math.round((this.cameraYaw + this.buildRotation) / (Math.PI * 0.5)) * (Math.PI * 0.5);
    const yaw = pieceType === 'ramp' ? baseYaw + Math.PI : baseYaw;
    let supportPiece: BuildPiece | null = null;

    // Aim at the upper half of a build piece to get a deterministic vertical stack socket.
    if (!forcedWorldPosition) {
      if (aimTarget.piece && placeTarget.y >= aimTarget.piece.position.y) {
        supportPiece = aimTarget.piece;
        supportY = getBuildSupportHeight(supportPiece.pieceType, supportPiece.position.y);
        snappedX = snap(supportPiece.position.x, BUILD_GRID_SIZE);
        snappedZ = snap(supportPiece.position.z, BUILD_GRID_SIZE);
      } else {
        let closestPiece: BuildPiece | null = null;
        let closestDistSq = 4.2 * 4.2;
        for (const piece of this.buildPieces) {
          const distSq = piece.position.distanceToSquared(placeTarget);
          if (distSq < closestDistSq) {
            closestDistSq = distSq;
            closestPiece = piece;
          }
        }
        if (closestPiece && placeTarget.y >= getBuildSupportHeight(closestPiece.pieceType, closestPiece.position.y) - 0.45) {
          supportPiece = closestPiece;
          supportY = getBuildSupportHeight(supportPiece.pieceType, supportPiece.position.y);
          snappedX = snap(supportPiece.position.x, BUILD_GRID_SIZE);
          snappedZ = snap(supportPiece.position.z, BUILD_GRID_SIZE);
        }
      }
    }

    const position = new THREE.Vector3(
      snappedX,
      pieceType === 'wall'
        ? supportY + WALL_HEIGHT * 0.5
        : pieceType === 'floor'
          ? supportY + FLOOR_THICKNESS * 0.5
          : supportY + RAMP_HEIGHT * 0.5,
      snappedZ
    );

    const valid = this.isBuildPlacementValid(actor, pieceType, position, yaw, supportPiece);
    return { position, yaw, valid };
  }

  private getBuildAimTarget(actor: Actor, forward: THREE.Vector3): { position: THREE.Vector3; piece: BuildPiece | null } {
    const direction = this.getAimDirection();
    this.raycaster.set(this.camera.position, direction);
    this.raycaster.far = 24;
    const hits = this.raycaster.intersectObjects(this.raycastTargets, true);
    for (const hit of hits) {
      const kind = hit.object.userData.kind as string | undefined;
      if (kind === 'static' || kind === 'build') {
        return {
          position: hit.point.clone(),
          piece: kind === 'build' ? (hit.object.userData.ref as BuildPiece | null) : null
        };
      }
    }

    const forwardX = actor.position.x + forward.x * 6.5;
    const forwardZ = actor.position.z + forward.z * 6.5;
    const forwardY = this.sampleGroundHeight(forwardX, forwardZ, actor.position.y + 2);
    return { position: new THREE.Vector3(forwardX, forwardY, forwardZ), piece: null };
  }

  private isBuildPlacementValid(
    actor: Actor,
    pieceType: BuildPieceType,
    position: THREE.Vector3,
    yaw: number,
    supportPiece: BuildPiece | null
  ): boolean {
    if (horizontalDistance(actor.position, position) > 12.5) {
      return false;
    }

    if (horizontalDistance(WORLD_CENTER, position) > MAP_RADIUS - 2) {
      return false;
    }

    const bounds = this.getBuildBounds(pieceType, position, yaw);

    for (const obstacle of this.staticObstacles) {
      if (buildBoundsOverlap(bounds, obstacle, 0.05) && bounds.minY < obstacle.height + 0.2) {
        return false;
      }
    }

    for (const node of this.resourceNodes) {
      if (buildBoundsOverlap(bounds, node.obstacle, 0.05)) {
        return false;
      }
    }

    for (const piece of this.buildPieces) {
      const pieceBounds = this.getBuildBounds(piece.pieceType, piece.position, piece.yaw);
      const verticalGap = Math.abs(bounds.minY - pieceBounds.minY);
      if (verticalGap < 0.45 && buildBoundsOverlap(bounds, pieceBounds, 0.12)) {
        return false;
      }
    }

    for (const other of this.actors) {
      if (!other.alive) {
        continue;
      }
      if (supportPiece === null && horizontalDistance(other.position, position) < other.radius + 1.4) {
        return false;
      }
    }

    return true;
  }

  private getBuildBounds(pieceType: BuildPieceType, position: THREE.Vector3, yaw: number): ObstacleBox & { minY: number; maxY: number } {
    const bounds = getBuildBounds(pieceType, position, yaw);
    return {
      ...bounds,
      height: bounds.maxY,
      mesh: this.previewMesh ?? this.buildGroup
    };
  }

  private moveActor(actor: Actor, velocity: THREE.Vector3, dt: number): void {
    const speedMultiplier = this.getMovementMultiplier(actor.position);
    const moveX = velocity.x * speedMultiplier * dt;
    const moveZ = velocity.z * speedMultiplier * dt;

    const tryPosition = this.tempVectorI.copy(actor.position);
    tryPosition.x += moveX;
    if (!this.isBlockedAt(tryPosition, actor.radius, actor.position.y + 1.4)) {
      actor.position.x = tryPosition.x;
    }

    tryPosition.copy(actor.position);
    tryPosition.z += moveZ;
    if (!this.isBlockedAt(tryPosition, actor.radius, actor.position.y + 1.4)) {
      actor.position.z = tryPosition.z;
    }

    const limit = MAP_RADIUS - actor.radius - 1.5;
    const offsetX = actor.position.x - WORLD_CENTER.x;
    const offsetZ = actor.position.z - WORLD_CENTER.z;
    const distanceSquared = (offsetX * offsetX) + (offsetZ * offsetZ);
    if (distanceSquared > limit * limit) {
      const scale = limit / Math.max(0.0001, Math.sqrt(distanceSquared));
      actor.position.x = WORLD_CENTER.x + offsetX * scale;
      actor.position.z = WORLD_CENTER.z + offsetZ * scale;
    }
  }

  private applyVerticalMotion(actor: Actor, dt: number): void {
    actor.verticalVelocity -= GRAVITY * dt;
    actor.position.y += actor.verticalVelocity * dt;

    const groundHeight = this.sampleGroundHeight(actor.position.x, actor.position.z, actor.position.y + 1.4);
    if (actor.position.y <= groundHeight) {
      actor.position.y = groundHeight;
      actor.verticalVelocity = 0;
      actor.grounded = true;
    } else {
      actor.grounded = false;
    }
  }

  private sampleGroundHeight(x: number, z: number, currentY: number): number {
    let height = this.sampleBaseTerrainHeight(x, z);

    for (const surface of this.walkableSurfaces) {
      if (x >= surface.minX && x <= surface.maxX && z >= surface.minZ && z <= surface.maxZ) {
        if (currentY >= surface.minApproachY && surface.height <= currentY + 2.5) {
          height = Math.max(height, surface.height);
        }
      }
    }

    for (const piece of this.buildPieces) {
      if (piece.pieceType === 'floor') {
        if (Math.abs(x - piece.position.x) <= FLOOR_SIZE * 0.5 && Math.abs(z - piece.position.z) <= FLOOR_SIZE * 0.5) {
          const top = piece.position.y + FLOOR_THICKNESS * 0.5;
          if (top <= currentY + 2.5) {
            height = Math.max(height, top);
          }
        }
        continue;
      }

      if (piece.pieceType === 'ramp') {
        const dx = x - piece.position.x;
        const dz = z - piece.position.z;
        const cos = Math.cos(-piece.yaw);
        const sin = Math.sin(-piece.yaw);
        const localX = dx * cos - dz * sin;
        const localZ = dx * sin + dz * cos;

        if (Math.abs(localX) <= RAMP_WIDTH * 0.5 && localZ >= -RAMP_LENGTH * 0.5 && localZ <= RAMP_LENGTH * 0.5) {
          const t = clamp((RAMP_LENGTH * 0.5 - localZ) / RAMP_LENGTH, 0, 1);
          const baseY = piece.position.y - RAMP_HEIGHT * 0.5;
          const surface = baseY + t * RAMP_HEIGHT + 0.15;
          if (surface <= currentY + 2.5) {
            height = Math.max(height, surface);
          }
        }
      }
    }

    return height;
  }

  private sampleBaseTerrainHeight(x: number, z: number): number {
    if (this.islandTerrain) {
      return Math.max(0, this.islandTerrain.sampleHeight(x, z));
    }

    let height = 0;

    for (const mound of this.terrainMounds) {
      const normalizedX = (x - mound.center.x) / Math.max(1, mound.radiusX);
      const normalizedZ = (z - mound.center.z) / Math.max(1, mound.radiusZ);
      const distanceSquared = (normalizedX * normalizedX) + (normalizedZ * normalizedZ);
      if (distanceSquared >= 1) {
        continue;
      }

      const falloff = 1 - distanceSquared;
      height = Math.max(height, mound.height * falloff * falloff);
    }

    return height;
  }

  private isBlockedAt(position: THREE.Vector3, radius: number, height: number): boolean {
    if (horizontalDistance(WORLD_CENTER, position) > MAP_RADIUS - radius - 1) {
      return true;
    }

    for (const obstacle of this.collisionIndex.queryCircle(position.x, position.z, radius)) {
      if (height > obstacle.height + 0.2) {
        continue;
      }

      const closestX = clamp(position.x, obstacle.minX, obstacle.maxX);
      const closestZ = clamp(position.z, obstacle.minZ, obstacle.maxZ);
      const dx = position.x - closestX;
      const dz = position.z - closestZ;
      if ((dx * dx) + (dz * dz) < radius * radius) {
        return true;
      }
    }

    return false;
  }

  private resolveActorSeparation(): void {
    const cadence = this.graphicsQuality === 'low' ? 3 : this.graphicsQuality === 'medium' ? 2 : 1;
    if (cadence > 1 && this.simulationTick % cadence !== 0) {
      return;
    }

    for (let i = 0; i < this.actors.length; i += 1) {
      const a = this.actors[i];
      if (!a.alive) {
        continue;
      }

      for (let j = i + 1; j < this.actors.length; j += 1) {
        const b = this.actors[j];
        if (!b.alive) {
          continue;
        }

        const minDistance = a.radius + b.radius;
        const dx = a.position.x - b.position.x;
        if (Math.abs(dx) >= minDistance) {
          continue;
        }

        const dz = a.position.z - b.position.z;
        if (Math.abs(dz) >= minDistance) {
          continue;
        }

        const distanceSquared = dx * dx + dz * dz;
        if (distanceSquared === 0 || distanceSquared >= minDistance * minDistance) {
          continue;
        }

        const distance = Math.sqrt(distanceSquared);
        const pushScale = ((minDistance - distance) * 0.5) / Math.max(distance, 0.0001);
        this.tempVectorA.set(dx * pushScale, 0, dz * pushScale);
        a.position.add(this.tempVectorA);
        b.position.sub(this.tempVectorA);
      }
    }
  }

  private updateActorVisual(actor: Actor): void {
    actor.group.position.copy(actor.position);
    actor.group.rotation.y = actor.yaw;
    const distanceToPlayer = actor === this.player ? 0 : horizontalDistance(actor.position, this.player.position);
    const detailedVisualDistance = this.getDetailedActorVisualDistance();
    const indicatorDistance = this.getIndicatorDistance();
    const heldItemDistance = this.getHeldItemVisualDistance();
    const shadowDistance = this.getShadowDistance();
    const useDetailedAnimation =
      actor === this.player ||
      distanceToPlayer <= detailedVisualDistance;
    for (const part of actor.detailParts) {
      part.visible = useDetailedAnimation;
    }
    const material = actor.ringMesh.material as THREE.MeshBasicMaterial;
    const frameDistance = horizontalDistance(actor.position, actor.lastPosition);
    const targetMoveBlend = actor.spawnState === 'grounded'
      ? clamp(frameDistance / Math.max(0.001, PLAYER_SPRINT_SPEED * FIXED_TIMESTEP), 0, 1)
      : actor.spawnState === 'parachuting'
        ? 0.24
        : 0;
    actor.moveBlend = THREE.MathUtils.lerp(actor.moveBlend, targetMoveBlend, actor.spawnState === 'grounded' ? 0.28 : 0.16);
    actor.stepTime += FIXED_TIMESTEP * THREE.MathUtils.lerp(2.1, 7.5, actor.moveBlend);
    actor.lastPosition.copy(actor.position);

    let idleBreath = 0;
    let torsoSway = 0;
    let strideBob = 0;
    let swing = 0;
    if (useDetailedAnimation) {
      swing = Math.sin(actor.stepTime) * 0.4 * actor.moveBlend;
      const counterSwing = Math.sin(actor.stepTime + Math.PI) * 0.4 * actor.moveBlend;
      idleBreath = Math.sin(this.matchTime * 2.4 + actor.stepTime * 0.16) * (actor.spawnState === 'grounded' ? 0.02 : 0.012);
      torsoSway = Math.cos(actor.stepTime * 0.42) * 0.05 * actor.moveBlend;
      strideBob = Math.abs(Math.cos(actor.stepTime * 1.5)) * 0.045 * actor.moveBlend;
      const airborneLean = actor.spawnState === 'parachuting' ? 0.28 : 0;
      actor.visualRoot.rotation.x = airborneLean;
      actor.visualRoot.rotation.y = torsoSway * 0.2;
      actor.visualRoot.rotation.z = actor.spawnState === 'parachuting' ? Math.sin(actor.stepTime * 0.5) * 0.04 : torsoSway * 0.24;
      actor.visualRoot.position.set(torsoSway * 0.07, idleBreath + strideBob, 0);
      actor.bodyMesh.rotation.x = actor.spawnState === 'parachuting' ? 0.08 : idleBreath * 0.45 + strideBob * 0.18;
      actor.bodyMesh.rotation.y = torsoSway * 0.12;
      actor.bodyMesh.rotation.z = torsoSway * 0.2;
      actor.headMesh.rotation.x = actor.spawnState === 'parachuting' ? -0.04 : idleBreath * 0.55;
      actor.headMesh.rotation.y = torsoSway * 0.3;
      actor.leftArmPivot.rotation.x = actor.spawnState === 'parachuting' ? -0.74 : swing * 0.55 - 0.1;
      actor.rightArmPivot.rotation.x = actor.spawnState === 'parachuting' ? -0.7 : counterSwing * 0.55 - 0.1;
      actor.leftArmPivot.rotation.z = actor.spawnState === 'parachuting' ? -0.08 : -0.12 - torsoSway * 0.72;
      actor.rightArmPivot.rotation.z = actor.spawnState === 'parachuting' ? 0.08 : 0.12 + torsoSway * 0.72;
      actor.leftLegPivot.rotation.x = actor.spawnState === 'parachuting' ? 0.34 : counterSwing * 0.58 + 0.04;
      actor.rightLegPivot.rotation.x = actor.spawnState === 'parachuting' ? 0.34 : swing * 0.58 + 0.04;
      actor.leftLegPivot.rotation.z = actor.spawnState === 'parachuting' ? 0.06 : -0.02 + torsoSway * 0.18;
      actor.rightLegPivot.rotation.z = actor.spawnState === 'parachuting' ? -0.06 : 0.02 - torsoSway * 0.18;
    } else {
      actor.visualRoot.rotation.set(0, 0, 0);
      actor.visualRoot.position.set(0, 0, 0);
      actor.bodyMesh.rotation.set(0, 0, 0);
      actor.headMesh.rotation.set(0, 0, 0);
      actor.leftArmPivot.rotation.set(-0.1, 0, -0.12);
      actor.rightArmPivot.rotation.set(-0.1, 0, 0.12);
      actor.leftLegPivot.rotation.set(0.04, 0, -0.02);
      actor.rightLegPivot.rotation.set(0.04, 0, 0.02);
    }
    actor.parachuteGroup.visible = actor.spawnState === 'parachuting';
    const showHeldItem = actor === this.player || distanceToPlayer <= heldItemDistance;
    if (showHeldItem) {
      this.syncActorLoadoutVisual(actor);
    }
    if (!showHeldItem) {
      actor.heldItemRoot.visible = false;
    } else {
      actor.heldItemRoot.position.set(
        0.58 + torsoSway * 0.05,
        1.54 + idleBreath + (actor.spawnState === 'grounded' ? strideBob * 0.5 : 0.06),
        0.24
      );
      actor.heldItemRoot.rotation.set(
        actor.spawnState === 'parachuting' ? 0.42 : 0.16 + swing * 0.08,
        -0.44,
        actor.spawnState === 'parachuting' ? -0.26 : 0.08 + torsoSway * 0.28
      );
    }

    const ringOpacity = actor === this.player
      ? 0
      : 0.26 + (1 - actor.health / actor.maxHealth) * 0.22;
    material.opacity = ringOpacity;
    actor.ringMesh.visible =
      actor !== this.player &&
      actor.alive &&
      actor.spawnState === 'grounded' &&
      distanceToPlayer < indicatorDistance + 16;
    const healthRatio = clamp(actor.health / Math.max(1, actor.maxHealth), 0, 1);
    const healthBarMaterial = actor.healthBarFill.material as THREE.MeshBasicMaterial;
    healthBarMaterial.color.setHex(
      healthRatio > 0.65 ? 0x66e37c : healthRatio > 0.3 ? 0xf0c65c : 0xff6b6b
    );
    actor.healthBarFill.scale.x = healthRatio;
    actor.healthBarFill.position.x = -0.48 + healthRatio * 0.48;
    actor.healthBarRoot.quaternion.copy(this.camera.quaternion);
    actor.healthBarRoot.visible =
      actor !== this.player &&
      actor.alive &&
      actor.spawnState === 'grounded' &&
      distanceToPlayer < indicatorDistance;
    actor.shadowMesh.scale.setScalar(actor.spawnState === 'parachuting' ? clamp(1.5 - (actor.position.y / SKYDIVE_ALTITUDE), 0.4, 1) : 1);
    actor.shadowMesh.visible = actor.spawnState === 'parachuting' || distanceToPlayer < shadowDistance;
    const shadowMaterial = actor.shadowMesh.material as THREE.MeshBasicMaterial;
    shadowMaterial.opacity = actor.spawnState === 'grounded'
      ? (distanceToPlayer < shadowDistance ? 0.16 : 0)
      : actor.spawnState === 'parachuting'
        ? 0.08
        : 0;
  }

  private tryAutoPickup(actor: Actor): void {
    if (!actor.alive || actor.spawnState !== 'grounded') {
      return;
    }

    if (actor.kind === 'player') {
      const interactDistanceSquared = INTERACT_DISTANCE * INTERACT_DISTANCE;
      for (let i = this.loot.length - 1; i >= 0; i -= 1) {
        const pickup = this.loot[i];
        if (!pickup || !this.canCollectPickup(actor, pickup) || !this.shouldAutoPickupForPlayer(actor, pickup)) {
          continue;
        }
        const dx = actor.position.x - pickup.position.x;
        const dz = actor.position.z - pickup.position.z;
        if ((dx * dx) + (dz * dz) > interactDistanceSquared) {
          continue;
        }
        this.collectPickup(actor, pickup);
      }
      return;
    }

    const closest = this.findNearestLoot(actor.position, INTERACT_DISTANCE, actor);
    if (closest) {
      this.collectPickup(actor, closest);
    }
  }

  private collectPickup(actor: Actor, pickup: LootPickup): void {
    if (!this.loot.includes(pickup)) {
      return;
    }

    if (pickup.kind === 'weapon' && pickup.weapon) {
      const existing = actor.inventory.weapons.find((weapon) => weapon.definition.id === pickup.weapon!.id);
      if (existing) {
        actor.inventory.ammo[pickup.weapon.ammoType] += pickup.weapon.reservePickup;
        if (actor.kind === 'player') {
          this.options.audio?.fortlitePickup();
          this.showMessage(`Ammo topped up for ${pickup.weapon.name}.`, 1.2);
          this.hud.showPickupNotice(`+ Ammo: ${pickup.weapon.name}`);
        }
      } else {
        const instance: WeaponInstance = {
          definition: pickup.weapon,
          magAmmo: pickup.weapon.magSize
        };

        this.cancelReload(actor);

        if (actor.inventory.weapons.length < MAX_WEAPON_SLOTS) {
          actor.inventory.weapons.push(instance);
          this.sortWeaponsByHotbarOrder(actor);
        } else {
          const replaceIndex = actor.kind === 'player'
            ? clamp(actor.inventory.weaponIndex, 0, actor.inventory.weapons.length - 1)
            : this.findWeakestWeaponIndex(actor.inventory.weapons);
          actor.inventory.weapons[replaceIndex] = instance;
          this.sortWeaponsByHotbarOrder(actor);
        }

        actor.inventory.mode = 'weapon';
        actor.inventory.weaponIndex = this.getWeaponSlotIndexById(pickup.weapon.id);
        actor.inventory.ammo[pickup.weapon.ammoType] += pickup.weapon.reservePickup;
        if (actor.kind === 'player') {
          this.options.audio?.fortlitePickup();
          this.showMessage(`Picked up ${pickup.weapon.name}.`, 1.4);
          this.hud.showPickupNotice(`+ ${pickup.weapon.name}`);
        }
      }
    } else if (pickup.kind === 'ammo' && pickup.ammoType && pickup.amount) {
      actor.inventory.ammo[pickup.ammoType] += pickup.amount;
      if (actor.kind === 'player') {
        this.options.audio?.fortlitePickup();
        this.showMessage(`+${pickup.amount} ${pickup.ammoType} ammo`, 1.1);
        this.hud.showPickupNotice(`+${pickup.amount} ${pickup.ammoType}`);
      }
    } else if (pickup.kind === 'material' && pickup.materialType && pickup.amount) {
      actor.inventory.materials[pickup.materialType] += pickup.amount;
      if (actor.kind === 'player') {
        this.options.audio?.fortlitePickup();
        this.showMessage(`+${pickup.amount} ${MATERIAL_DISPLAY_NAMES[pickup.materialType]}`, 1.1);
        this.hud.showPickupNotice(`+${pickup.amount} ${MATERIAL_DISPLAY_NAMES[pickup.materialType]}`);
      }
    } else if (pickup.kind === 'medkit') {
      const healed = Math.ceil(actor.maxHealth - actor.health);
      if (healed <= 0) {
        return;
      }
      actor.health = actor.maxHealth;
      if (actor.kind === 'player') {
        this.options.audio?.fortliteHeal();
        this.showMessage(`Medkit used. +${healed} HP`, 1.1);
        this.hud.showPickupNotice(`+${healed} HP (Medkit)`);
      }
    }

    this.loot = this.loot.filter((entry) => entry.id !== pickup.id);
    this.lootGroup.remove(pickup.mesh);
    this.disposeObject(pickup.mesh);
  }

  private getActorTotalAmmo(actor: Actor): number {
    let sum = 0;
    for (const weapon of actor.inventory.weapons) {
      sum += weapon.magAmmo + (actor.inventory.ammo[weapon.definition.ammoType] ?? 0);
    }
    return sum;
  }

  private applyDamage(target: Actor, amount: number, attacker: Actor | null, reason: 'weapon' | 'storm', isCritical = false): void {
    void isCritical;
    if (!target.alive || (attacker && this.areTeammates(attacker, target))) {
      return;
    }

    // Give a newly landed player a short combat window to orient, pick up the
    // guaranteed starter kit, and move. Storm damage intentionally still
    // applies so the protection cannot be used to ignore the storm.
    if (target === this.player && reason === 'weapon' && target.spawnProtectionTimer > 0) {
      return;
    }

    target.health -= amount;
    if (target.kind === 'player' && amount > 0.01) {
      if (this.playerDamageSoundCooldown <= 0) {
        this.options.audio?.fortliteDamage();
        this.playerDamageSoundCooldown = reason === 'storm' ? 0.45 : 0.12;
      }
      if (attacker) {
        const dx = attacker.position.x - target.position.x;
        const dz = attacker.position.z - target.position.z;
        const angle = Math.atan2(dz, dx) - this.cameraYaw;
        this.hud.flashHit(angle);
      } else {
        this.hud.flashHit(0);
      }
    }

    // Bot reactions to taking damage
    if (target.kind === 'bot' && target.ai && attacker) {
      const brain = target.ai;
      brain.targetActorId = attacker.id;
      brain.lastSeenTargetPosition = attacker.position.clone();
      brain.targetMemoryTimer = brain.profile.memoryDuration;

      // Defensive building under fire
      if (
        this.totalMaterials(target.inventory.materials) >= BUILD_COST &&
        this.rng.next() < brain.profile.buildFrequency &&
        brain.buildCooldown <= 0
      ) {
        const wall = calculateDefensiveWallPlacement(target.position, attacker.position);
        this.tryPlaceBuild(target, 'wall', wall.position, wall.yaw);
        brain.buildCooldown = this.rng.range(1.6, 3.2);
      }

      // Check retreat
      const totalAmmo = this.getActorTotalAmmo(target);
      if (shouldBotRetreat(target.health, target.maxHealth, totalAmmo, brain.profile.aggression)) {
        brain.state = 'retreat';
        brain.retreatTimer = 3.5;
      }
    }

    if (target.health > 0) {
      return;
    }

    target.health = 0;
    target.alive = false;
    target.group.visible = false;
    this.raycastTargets = this.raycastTargets.filter((entry) => entry.userData.ref !== target);

    if (attacker) {
      attacker.eliminationCount += 1;
      const weaponId = attacker.inventory.weapons[attacker.inventory.weaponIndex]?.definition.id ?? 'rifle';
      this.telemetry.recordKill(weaponId, reason);
      if (attacker.kind === 'player') {
        this.options.audio?.explosion();
        this.showMessage(`Eliminated ${target.id}.`, 1.6);
      }
    }

    this.dropActorLoot(target);

    if (target.kind === 'player') {
      const livingTeammate = this.isDuosMode() ? this.findLivingTeammate(target) : null;
      if (livingTeammate) {
        this.transferPlayerControl(livingTeammate);
        return;
      }

      if (this.networkClient) {
        this.spectatingTargetId = attacker?.id ?? null;
        this.startSpectating();
        this.showMessage('You were eliminated. Now spectating remaining players.', 3);
        return;
      }

      const canSpectate = this.actors.some((a) => a.alive && a !== this.player);
      this.endMatch(
        'Defeat',
        canSpectate
          ? 'You were eliminated. You can spectate remaining players or drop into a new match.'
          : 'You were eliminated. Press Enter or use the button to drop into a new match.',
        false,
        undefined,
        canSpectate
      );
      if (reason === 'storm') {
        this.showMessage('The storm got you.', 2.5);
      }
    }
  }

  private dropActorLoot(actor: Actor): void {
    const dropOrigin = actor.position.clone();

    for (const weapon of actor.inventory.weapons) {
      this.createWeaponPickup(dropOrigin.clone().add(new THREE.Vector3(this.rng.range(-1.2, 1.2), 0, this.rng.range(-1.2, 1.2))), weapon.definition, false);
      const reserve = actor.inventory.ammo[weapon.definition.ammoType];
      if (reserve > 0) {
        this.createAmmoPickup(dropOrigin.clone().add(new THREE.Vector3(this.rng.range(-1.4, 1.4), 0, this.rng.range(-1.4, 1.4))), weapon.definition.ammoType, Math.min(reserve, weapon.definition.reservePickup));
      }
    }

    for (const material of MATERIAL_PRIORITY) {
      const amount = actor.inventory.materials[material];
      if (amount <= 0) {
        continue;
      }

      this.createMaterialPickup(
        dropOrigin.clone().add(new THREE.Vector3(this.rng.range(-1.6, 1.6), 0, this.rng.range(-1.6, 1.6))),
        material,
        Math.max(12, Math.floor(amount * 0.5))
      );
    }
  }

  private checkMatchEnd(): void {
    if (this.state === 'ended') {
      return;
    }

    const aliveTeams = this.getAliveTeamCount();
    if (aliveTeams > 1) {
      return;
    }

    if (this.player.alive) {
      this.endMatch(
        'Victory Royale',
        this.isDuosMode()
          ? 'Your duo outlasted every other team. Press Enter or use the button to queue another match.'
          : 'You outlasted every bot and survived the storm. Press Enter or use the button to queue another offline match.',
        true,
        { placement: 1, eliminations: this.player.eliminationCount, survivalTime: this.matchTime },
        false
      );
    } else {
      this.endMatch('Defeat', 'Another bot won the match. Press Enter or use the button to try again.', false, undefined, false);
    }
  }

  private endMatch(
    title: string,
    body: string,
    won: boolean,
    statsOverride?: { placement: number; eliminations: number; survivalTime: number },
    canSpectate = false
  ): void {
    this.state = 'ended';
    const placement = statsOverride?.placement ?? (won ? 1 : this.getAliveTeamCount() + 1);
    const eliminations = statsOverride?.eliminations ?? this.player.eliminationCount;
    const survivalTime = statsOverride?.survivalTime ?? this.matchTime;
    if (this.options.showEndScreen !== false) {
      this.hud.showEndScreen(title, body, won, { placement, eliminations, survivalTime }, canSpectate);
    }
    if (won) {
      this.options.audio?.fortliteVictory();
    } else {
      this.options.audio?.fortliteDefeat();
    }
    this.reportMatchResult(won);
  }

  private reportMatchResult(won: boolean): void {
    if (this.matchResultSent) {
      return;
    }

    this.matchResultSent = true;
    this.options.onMatchEnd?.({
      won,
      placement: this.calculatePlacement(),
      eliminations: this.getDisplayedEliminationCount(),
      survivalTime: Math.round(this.matchTime),
    });
  }

  private calculatePlacement(): number {
    if (!this.player) {
      return 0;
    }

    const aliveCount = this.isDuosMode() ? this.getAliveTeamCount() : this.actors.filter((actor) => actor.alive).length;
    return this.player.alive ? aliveCount : aliveCount + 1;
  }

  private updateHud(): void {
    const weapon = this.getEquippedWeapon(this.player);
    const aliveCount = this.actors.filter((actor) => actor.alive).length;
    const teammate = this.findLivingTeammate(this.player);
    const pickupPrompt = this.player.spawnState === 'grounded'
      ? this.findNearestLoot(this.player.position, INTERACT_DISTANCE, this.player)
      : null;
    const initialStormRadius = MAP_RADIUS - 3;
    const finalStormRadius = STORM_PHASES[STORM_PHASES.length - 1]?.targetRadius ?? 1;
    const initialStormArea = Math.PI * initialStormRadius * initialStormRadius;
    const finalStormArea = Math.PI * finalStormRadius * finalStormRadius;
    const currentStormArea = Math.PI * this.storm.currentRadius * this.storm.currentRadius;
    const stormProgress = clamp(
      ((initialStormArea - currentStormArea) / Math.max(1, initialStormArea - finalStormArea)) * 100,
      0,
      100
    );
    const distFromCenter = horizontalDistance(this.player.position, this.storm.currentCenter);
    const stormDiff = distFromCenter - this.storm.currentRadius;
    const isInStorm = this.isStormActive() && stormDiff > 0;
    const stormText = !this.isStormActive()
      ? `Storm in ${Math.ceil(Math.max(0, STORM_START_DELAY - this.matchTime))}s`
      : isInStorm
        ? `IN STORM • ${STORM_DAMAGE_PER_SECOND} HP/s`
      : `Storm Phase ${stormProgress.toFixed(0)}%`;

    const statusText = this.player.spawnState === 'parachuting'
        ? 'Parachuting to target'
        : this.player.spawnProtectionTimer > 0
          ? `Drop shield ${Math.ceil(this.player.spawnProtectionTimer)}s`
        : this.player.reloadTimer > 0 && weapon
          ? `Reloading ${weapon.definition.name}`
          : this.isBuildMode()
            ? this.buildPlacementValid
              ? `Placement clear: ${this.selectedBuildPiece}`
              : `Placement blocked: ${this.selectedBuildPiece}`
            : this.isPointInWater(this.player.position)
              ? 'Wading through water'
              : this.player.inventory.mode === 'harvest'
                ? 'Pickaxe ready'
                : weapon
                  ? `${weapon.definition.name} ready`
                  : 'Find a weapon';

    const stormDepth = Math.max(0, stormDiff);
    const stormIntensity = isInStorm ? clamp(0.35 + stormDepth / 30, 0.35, 1) : 0;
    this.hud.updateStormIntensity(stormIntensity);

    this.hud.render({
      health: this.player.health,
      maxHealth: this.player.maxHealth,
      weaponName: this.isBuildMode() ? `Build Tool (${this.selectedBuildPiece})` : weapon ? weapon.definition.name : 'Pickaxe',
      ammoInMag: this.isBuildMode() || !weapon ? 0 : weapon.magAmmo,
      ammoReserve: this.isBuildMode() || !weapon ? 0 : this.player.inventory.ammo[weapon.definition.ammoType],
      aliveCount,
      eliminationCount: this.getDisplayedEliminationCount(),
      materials: this.player.inventory.materials,
      stormText,
      isInStorm,
      bannerText: this.getBannerText(pickupPrompt),
      buildMode: this.isBuildMode(),
      buildPieceType: this.selectedBuildPiece,
      pointerLocked: this.isPointerLocked(),
      compassText: this.getCompassText(),
      statusText,
      showHelp: this.helpVisible,
      hotbarItems: this.getHotbarItems(),
      minimap: {
        mapRadius: MAP_RADIUS,
        playerX: this.player.position.x,
        playerZ: this.player.position.z,
        playerYaw: this.player.yaw,
        teammateX: teammate?.position.x ?? null,
        teammateZ: teammate?.position.z ?? null,
        stormCenterX: this.storm.currentCenter.x,
        stormCenterZ: this.storm.currentCenter.z,
        stormRadius: this.storm.currentRadius,
        safeZoneCenterX: this.storm.targetCenter.x,
        safeZoneCenterZ: this.storm.targetCenter.z,
        safeZoneRadius: this.storm.targetRadius
      }
    });
    this.options.onPlacementChange?.(this.calculatePlacement());
  }

  private render(): void {
    const renderAlpha = this.getRenderInterpolationAlpha();
    this.updateRenderTransforms(renderAlpha);
    this.updateCamera(renderAlpha);
    this.updateShadowRegion();
    this.syncViewModel(false);
    const now = performance.now();
    if (this.state !== 'inProgress' || now - this.lastHudRenderTime >= this.getHudUpdateIntervalMs()) {
      this.updateHud();
      this.lastHudRenderTime = now;
    }
    if (this.islandTerrain) {
      this.islandTerrain.waterMesh.material.uniforms.elapsed.value = this.matchTime;
    }
    this.renderer.render(this.scene, this.camera);
  }

  private updateShadowRegion(): void {
    if (!this.sun.castShadow) return;
    const x = snap(this.camera.position.x, 32);
    const z = snap(this.camera.position.z, 32);
    const target = this.sun.target.position;
    if (target.x === x && target.z === z) return;

    // Only static island meshes cast shadows. Reuse the map while the
    // camera stays within the same region.
    this.sun.position.x += x - target.x;
    this.sun.position.z += z - target.z;
    target.set(x, 0, z);
    this.renderer.shadowMap.needsUpdate = true;
  }

  private getRenderInterpolationAlpha(): number {
    return clamp(this.accumulator / FIXED_TIMESTEP, 0, 1);
  }

  private updateRenderTransforms(alpha: number): void {
    for (const actor of this.actors) {
      if ((!actor.alive && actor !== this.player) || (actor !== this.player && !actor.group.visible)) {
        continue;
      }
      actor.group.position.lerpVectors(actor.previousPosition, actor.position, alpha);
    }
  }

  private updateResourceVisuals(): void {
    const resourceRenderDistance = this.getResourceRenderDistance();
    if (resourceRenderDistance === Infinity) {
      return;
    }

    const resourceRenderDistanceSquared = resourceRenderDistance * resourceRenderDistance;
    for (const node of this.resourceNodes) {
      const dx = node.position.x - this.player.position.x;
      const dz = node.position.z - this.player.position.z;
      node.mesh.visible =
        (dx * dx) + (dz * dz) <= resourceRenderDistanceSquared &&
        this.isLowQualityWorldPositionVisible(node.position, resourceRenderDistance);
    }
  }

  private addLandingDust(position: THREE.Vector3, duration = 0.6): void {
    while (this.landingDustEffects.length >= this.maxLandingDustEffects) {
      const oldest = this.landingDustEffects.shift();
      if (oldest) {
        this.effectsGroup.remove(oldest.mesh);
        disposeLandingDust(oldest);
      }
    }

    const dust = createLandingDust(position, duration);
    this.effectsGroup.add(dust.mesh);
    this.landingDustEffects.push(dust);
  }

  private isFirstPersonView(): boolean {
    return this.player.alive &&
      this.player.spawnState === 'grounded' &&
      (this.mouseDown.has(2) || this.keysDown.has('KeyE')) &&
      !this.isBuildMode();
  }

  private updatePlayerPerspectiveVisibility(firstPerson: boolean): void {
    if (!this.player) {
      return;
    }

    for (const part of this.player.bodyParts) {
      part.visible = !firstPerson;
    }
    this.player.parachuteGroup.visible = !firstPerson && this.player.spawnState === 'parachuting';
    this.player.ringMesh.visible = false;
  }

  private resolveCameraCollision(origin: THREE.Vector3, desiredPosition: THREE.Vector3): THREE.Vector3 {
    const direction = desiredPosition.clone().sub(origin);
    const distance = direction.length();
    if (distance <= 0.001) {
      return desiredPosition;
    }

    direction.normalize();
    this.raycaster.set(origin, direction);
    this.raycaster.far = distance;
    const hits = this.raycaster.intersectObjects(this.cameraObstacles, true);
    for (const hit of hits) {
      const kind = hit.object.userData.kind as string | undefined;
      if (kind !== 'static' && kind !== 'resource' && kind !== 'build') {
        continue;
      }

      return origin.clone().addScaledVector(direction, Math.max(0.2, hit.distance - CAMERA_COLLISION_PADDING));
    }

    return desiredPosition;
  }

  private updateCamera(renderAlpha = 1): void {
    if (!this.player) {
      return;
    }

    if (!this.player.alive) {
      let target = this.spectatingTargetId ? this.findActorById(this.spectatingTargetId) : null;
      if (!target || !target.alive) {
        target = this.findNextLivingActor(null);
        this.spectatingTargetId = target?.id || null;
      }

      if (target) {
        this.hud.setSpectating(target.name || target.id);
        const targetPosition = this.tempVectorI.lerpVectors(target.previousPosition, target.position, renderAlpha);
        const pivot = targetPosition.clone().add(new THREE.Vector3(0, 1.8, 0));
        const horizontalForward = this.tempVectorE.set(Math.sin(this.cameraYaw), 0, Math.cos(this.cameraYaw));
        const desiredPos = pivot.clone()
          .add(new THREE.Vector3(0, 1.6, 0))
          .addScaledVector(horizontalForward, -6.5);
        this.cameraRigPosition.lerp(desiredPos, 0.25);
        this.cameraLookPosition.lerp(pivot, 0.3);
        this.camera.position.copy(this.cameraRigPosition);
        this.camera.lookAt(this.cameraLookPosition);
      }
      return;
    }

    const firstPerson = this.isFirstPersonView();
    const zoomTarget = firstPerson ? ZOOMED_CAMERA_FOV : DEFAULT_CAMERA_FOV;
    const nextFov = THREE.MathUtils.lerp(this.camera.fov, zoomTarget, CAMERA_FOV_LERP);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    const aimDirection = this.tempVectorD.copy(this.getInputAimDirection());
    const horizontalForward = this.tempVectorE.set(Math.sin(this.cameraYaw), 0, Math.cos(this.cameraYaw));
    const right = this.tempVectorF.set(-horizontalForward.z, 0, horizontalForward.x);
    const pivotHeight = this.player.spawnState === 'parachuting'
        ? 2.2
        : PLAYER_EYE_HEIGHT;
    const playerRenderPosition = this.tempVectorI.lerpVectors(this.player.previousPosition, this.player.position, renderAlpha);
    const pivot = this.tempVectorG.copy(playerRenderPosition).setY(playerRenderPosition.y + pivotHeight);
    let desiredPosition: THREE.Vector3;
    let lookTarget: THREE.Vector3;

    if (firstPerson) {
      desiredPosition = this.tempVectorH.copy(pivot);
      lookTarget = this.tempVectorA.copy(pivot).addScaledVector(aimDirection, 24);
    } else {
      const cameraDistance = this.player.spawnState === 'parachuting'
          ? PARACHUTE_CAMERA_DISTANCE
          : THIRD_PERSON_CAMERA_DISTANCE;
      const cameraHeight = this.player.spawnState === 'parachuting'
          ? THIRD_PERSON_CAMERA_HEIGHT + 1.35
          : THIRD_PERSON_CAMERA_HEIGHT;
      const shoulderOffset = this.player.spawnState === 'parachuting' ? 0.32 : THIRD_PERSON_CAMERA_SHOULDER;
      desiredPosition = this.tempVectorH.copy(pivot)
        .add(this.tempVectorB.set(0, cameraHeight, 0))
        .addScaledVector(horizontalForward, -cameraDistance)
        .addScaledVector(right, shoulderOffset);
      if (this.shouldUseCameraCollision()) {
        desiredPosition = this.resolveCameraCollision(this.tempVectorC.copy(pivot).add(this.tempVectorB.set(0, 0.55, 0)), desiredPosition);
      }
      lookTarget = this.tempVectorA.copy(pivot).addScaledVector(aimDirection, this.player.spawnState === 'parachuting' ? 20 : 22);
    }

    if (!this.cameraRigInitialized || this.lastFirstPersonView !== firstPerson) {
      this.cameraRigPosition.copy(desiredPosition);
      this.cameraLookPosition.copy(lookTarget);
      this.cameraRigInitialized = true;
    } else {
      this.cameraRigPosition.lerp(desiredPosition, firstPerson ? 0.4 : CAMERA_POSITION_LERP);
      this.cameraLookPosition.lerp(lookTarget, firstPerson ? 0.42 : CAMERA_LOOK_LERP);
    }

    this.camera.position.copy(this.cameraRigPosition);
    this.camera.lookAt(this.cameraLookPosition);
    if (this.skyDome) {
      this.skyDome.position.copy(this.camera.position);
    }
    this.updatePlayerPerspectiveVisibility(firstPerson);
    this.lastFirstPersonView = firstPerson;
  }

  private getInputAimDirection(): THREE.Vector3 {
    const cosPitch = Math.cos(this.cameraPitch);
    return new THREE.Vector3(
      Math.sin(this.cameraYaw) * cosPitch,
      Math.sin(this.cameraPitch),
      Math.cos(this.cameraYaw) * cosPitch
    ).normalize();
  }

  private getAimDirection(): THREE.Vector3 {
    if (this.cameraRigInitialized) {
      const direction = this.camera.getWorldDirection(new THREE.Vector3());
      if (direction.lengthSq() > 0.0001) {
        return direction.normalize();
      }
    }

    return this.getInputAimDirection();
  }

  private getCompassText(): string {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const degrees = ((THREE.MathUtils.radToDeg(this.cameraYaw) % 360) + 360) % 360;
    const direction = directions[Math.round(degrees / 45) % directions.length];
    return `${direction} ${Math.round(degrees)}°`;
  }

  private getHotbarItems(): Array<{ key: string; label: string; detail: string; active: boolean }> {
    if (this.isBuildMode()) {
      return [
        { key: 'Z', label: 'Wall', detail: '20 mats', active: this.selectedBuildPiece === 'wall' },
        { key: 'X', label: 'Floor', detail: '20 mats', active: this.selectedBuildPiece === 'floor' },
        { key: 'C', label: 'Ramp', detail: '20 mats', active: this.selectedBuildPiece === 'ramp' }
      ];
    }

    const items = [
      { key: 'G', label: 'Pickaxe', detail: 'Harvest', active: this.player.inventory.mode === 'harvest' }
    ];

    return items.concat(WEAPON_DEFINITIONS.map((definition, slotIndex) => {
      const weapon = this.getWeaponForSlot(this.player, slotIndex);
      return {
        key: String(slotIndex + 1),
        label: definition.name,
        detail: weapon ? `${weapon.magAmmo}/${this.player.inventory.ammo[definition.ammoType]}` : 'Pick up gun',
        active: this.player.inventory.mode === 'weapon' && this.player.inventory.weaponIndex === slotIndex
      };
    }));
  }

  private getBannerText(nearbyPickup: LootPickup | null): string {
    if (this.state === 'ended') {
      return this.player.alive ? 'Victory. Press Enter or use the button to start another match.' : 'Defeat. Press Enter or use the button to restart.';
    }

    if (this.timedMessage) {
      return this.timedMessage.text;
    }

    if (!this.isPointerLocked()) {
      return 'Click once to capture the mouse for unlimited 360 look. FortLite defaults to third-person, and right click or hold E switches to first-person aim.';
    }

    if (this.player.spawnState === 'parachuting') {
      return 'Parachuting. Steer with WASD, choose your direction, and race to loot before the storm timer expires.';
    }

    if (this.isStormActive() && this.isOutsideStorm(this.player.position)) {
      return `IN THE STORM — taking ${STORM_DAMAGE_PER_SECOND} HP/s. Sprint to the safe zone.`;
    }

    if (nearbyPickup) {
      return `Walk over ${this.describePickup(nearbyPickup)} to pick it up automatically.`;
    }

    if (this.isBuildMode()) {
      const material = this.getAvailableBuildMaterial(this.player);
      if (!material) {
        return 'Build mode active, but you need at least 20 materials to place a piece.';
      }
      return this.buildPlacementValid
        ? `Valid ${this.selectedBuildPiece} placement. Left click to place, R to rotate, Q to exit.`
        : `Blocked ${this.selectedBuildPiece} placement. Aim at clear terrain or rotate with R.`;
    }

    if (this.isOutsideStorm(this.player.position)) {
      return 'You are outside the storm. Sprint back into the safe zone.';
    }

    if (this.player.inventory.mode === 'harvest') {
      return 'Harvest trees, rocks, and player-made builds with the pickaxe, or switch to Rifle, Shotgun, or SMG with 1, 2, or 3.';
    }

    return this.isDuosMode()
      ? 'Stay armed, keep moving, and keep your duo alive. Right click or hold E snaps you into first-person aim.'
      : 'Stay armed, keep moving, and be the last survivor standing. Right click or hold E snaps you into first-person aim.';
  }

  private showMessage(text: string, duration = 1.6): void {
    this.timedMessage = { text, timeRemaining: duration };
  }

  private refreshNavigation(): void {
    const dynamicObstacles = this.buildPieces
      .map((piece) => piece.obstacle)
      .filter((entry): entry is ObstacleBox => Boolean(entry));
    this.collisionObstacles = [...this.staticObstacles, ...this.resourceNodes.map((node) => node.obstacle), ...dynamicObstacles];
    this.collisionIndex.rebuild(this.collisionObstacles);
    this.pathfinder.rebuild(this.collisionObstacles);
  }

  private describePickup(pickup: LootPickup): string {
    if (pickup.kind === 'weapon' && pickup.weapon) {
      return pickup.weapon.name;
    }
    if (pickup.kind === 'ammo' && pickup.amount && pickup.ammoType) {
      return `${pickup.amount} ${pickup.ammoType} ammo`;
    }
    if (pickup.kind === 'material' && pickup.amount && pickup.materialType) {
      return `${pickup.amount} ${pickup.materialType}`;
    }
    if (pickup.kind === 'medkit') {
      return 'medkit';
    }
    return 'loot';
  }

  private shouldAutoPickupForPlayer(actor: Actor, pickup: LootPickup): boolean {
    return this.canCollectPickup(actor, pickup);
  }

  private canCollectPickup(actor: Actor, pickup: LootPickup): boolean {
    if (pickup.kind === 'medkit') {
      return actor.health < actor.maxHealth;
    }

    return true;
  }

  private getWeaponSlotIndexById(weaponId: string): number {
    const index = WEAPON_DEFINITIONS.findIndex((weapon) => weapon.id === weaponId);
    return index === -1 ? 0 : index;
  }

  private sortWeaponsByHotbarOrder(actor: Actor): void {
    actor.inventory.weapons.sort(
      (a, b) => this.getWeaponSlotIndexById(a.definition.id) - this.getWeaponSlotIndexById(b.definition.id)
    );
  }

  private getWeaponForSlot(actor: Actor, slotIndex: number): WeaponInstance | null {
    const definition = WEAPON_DEFINITIONS[slotIndex];
    if (!definition) {
      return null;
    }

    return actor.inventory.weapons.find((weapon) => weapon.definition.id === definition.id) ?? null;
  }

  private getOwnedWeaponSlots(actor: Actor): number[] {
    return actor.inventory.weapons
      .map((weapon) => this.getWeaponSlotIndexById(weapon.definition.id))
      .sort((a, b) => a - b);
  }

  private selectWeaponSlot(actor: Actor, slotIndex: number): boolean {
    const weapon = this.getWeaponForSlot(actor, slotIndex);
    if (!weapon) {
      return false;
    }

    const switchingWeapons = actor.inventory.mode !== 'weapon' || actor.inventory.weaponIndex !== slotIndex;
    if (switchingWeapons) {
      this.cancelReload(actor);
    }
    actor.inventory.mode = 'weapon';
    actor.inventory.weaponIndex = slotIndex;
    return true;
  }

  private cancelReload(actor: Actor): void {
    actor.reloadTimer = 0;
    actor.reloadWeaponId = null;
  }

  private findNearestLoot(position: THREE.Vector3, maxDistance: number, actor?: Actor): LootPickup | null {
    let closest: LootPickup | null = null;
    let bestDistanceSquared = maxDistance * maxDistance;

    for (const pickup of this.loot) {
      if (actor && !this.canCollectPickup(actor, pickup)) {
        continue;
      }
      const dx = position.x - pickup.position.x;
      const dz = position.z - pickup.position.z;
      const distanceSquared = (dx * dx) + (dz * dz);
      if (distanceSquared < bestDistanceSquared) {
        bestDistanceSquared = distanceSquared;
        closest = pickup;
      }
    }

    return closest;
  }

  private findBestLootForActor(actor: Actor, maxDistance: number): LootPickup | null {
    let best: LootPickup | null = null;
    let bestScore = 0;

    for (const pickup of this.loot) {
      if (!this.canCollectPickup(actor, pickup)) {
        continue;
      }
      const distance = horizontalDistance(actor.position, pickup.position);
      if (distance > maxDistance) {
        continue;
      }

      let score = 0;
      if (pickup.kind === 'weapon' && pickup.weapon) {
        const hasWeapon = actor.inventory.weapons.some((weapon) => weapon.definition.id === pickup.weapon!.id);
        score = hasWeapon ? 12 : this.weaponScore(pickup.weapon) * 0.8;
        if (actor.inventory.weapons.length === 0) {
          score += 240;
        }
      } else if (pickup.kind === 'ammo' && pickup.amount && pickup.ammoType) {
        score = 45 - distance;
        for (const weapon of actor.inventory.weapons) {
          if (weapon.definition.ammoType === pickup.ammoType) {
            score += 40;
          }
        }
      } else if (pickup.kind === 'material' && pickup.amount) {
        score = this.totalMaterials(actor.inventory.materials) < 36 ? pickup.amount + 18 : pickup.amount * 0.4;
      } else if (pickup.kind === 'medkit') {
        const missingHealth = actor.maxHealth - actor.health;
        score = missingHealth > 18 ? 120 + missingHealth * 2.4 : 0;
      }

      score -= distance * 1.2;
      if (score > bestScore) {
        bestScore = score;
        best = pickup;
      }
    }

    return best;
  }

  private areTeammates(actor: Actor, other: Actor): boolean {
    return actor.teamId === other.teamId;
  }

  private findLivingTeammate(actor: Actor): Actor | null {
    if (!this.isDuosMode()) {
      return null;
    }

    return this.actors.find((other) => other.id !== actor.id && other.alive && this.areTeammates(actor, other)) ?? null;
  }

  private transferPlayerControl(nextPlayer: Actor): void {
    this.player = nextPlayer;
    this.refreshActorPresentations();
    this.cameraYaw = nextPlayer.yaw;
    this.cameraPitch = 0.05;
    this.cameraRigInitialized = false;
    this.lastFirstPersonView = false;
    this.pendingLookDeltaX = 0;
    this.pendingLookDeltaY = 0;
    this.viewModelKick = 0;
    this.viewModelMoveBlend = 0;
    this.viewModelSway.set(0, 0);
    this.syncViewModel(true);
    this.showMessage('Your duo partner is still alive. Control swapped to them.', 2.6);
  }

  private getAliveTeamCount(): number {
    const aliveTeams = new Set<number>();
    for (const actor of this.actors) {
      if (actor.alive) {
        aliveTeams.add(actor.teamId);
      }
    }
    return aliveTeams.size;
  }

  private getDisplayedEliminationCount(): number {
    if (!this.isDuosMode()) {
      return this.player.eliminationCount;
    }

    return this.actors
      .filter((actor) => actor.teamId === this.player.teamId)
      .reduce((total, actor) => total + actor.eliminationCount, 0);
  }

  private findVisibleEnemy(actor: Actor, range: number): Actor | null {
    let closest: Actor | null = null;
    let bestDistanceSquared = range * range;

    for (const other of this.actors) {
      if (!other.alive || other.spawnState !== 'grounded' || other.id === actor.id || this.areTeammates(actor, other)) {
        continue;
      }

      const dx = other.position.x - actor.position.x;
      const dz = other.position.z - actor.position.z;
      const distanceSquared = dx * dx + dz * dz;
      if (distanceSquared >= bestDistanceSquared) {
        continue;
      }

      const hasSight = this.shouldUsePreciseBotSight(actor, other)
        ? this.hasLineOfSight(actor, other)
        : Math.sqrt(distanceSquared) < 28;

      if (!canPerceiveTarget(actor.position, actor.yaw, other.position, range, hasSight)) {
        continue;
      }

      bestDistanceSquared = distanceSquared;
      closest = other;
    }

    return closest;
  }

  private doesSegmentIntersectObstacle2d(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    obstacle: Pick<ObstacleBox, 'minX' | 'maxX' | 'minZ' | 'maxZ'>
  ): boolean {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    let minTime = 0;
    let maxTime = 1;

    if (Math.abs(dx) < 0.0001) {
      if (fromX < obstacle.minX || fromX > obstacle.maxX) {
        return false;
      }
    } else {
      const inverse = 1 / dx;
      let xStart = (obstacle.minX - fromX) * inverse;
      let xEnd = (obstacle.maxX - fromX) * inverse;
      if (xStart > xEnd) {
        [xStart, xEnd] = [xEnd, xStart];
      }
      minTime = Math.max(minTime, xStart);
      maxTime = Math.min(maxTime, xEnd);
      if (minTime > maxTime) {
        return false;
      }
    }

    if (Math.abs(dz) < 0.0001) {
      return fromZ >= obstacle.minZ && fromZ <= obstacle.maxZ;
    }

    const inverse = 1 / dz;
    let zStart = (obstacle.minZ - fromZ) * inverse;
    let zEnd = (obstacle.maxZ - fromZ) * inverse;
    if (zStart > zEnd) {
      [zStart, zEnd] = [zEnd, zStart];
    }
    minTime = Math.max(minTime, zStart);
    maxTime = Math.min(maxTime, zEnd);
    return minTime <= maxTime;
  }

  private hasCheapLineOfSight(from: Actor, to: Actor): boolean {
    const originY = from.position.y + PLAYER_EYE_HEIGHT;
    const targetY = to.position.y + 1.35;
    const minSightHeight = Math.min(originY, targetY) - 0.08;
    const minX = Math.min(from.position.x, to.position.x);
    const maxX = Math.max(from.position.x, to.position.x);
    const minZ = Math.min(from.position.z, to.position.z);
    const maxZ = Math.max(from.position.z, to.position.z);

    for (const obstacle of this.collisionIndex.queryBounds(minX, minZ, maxX, maxZ)) {
      if (obstacle.height < minSightHeight) {
        continue;
      }
      if (this.doesSegmentIntersectObstacle2d(from.position.x, from.position.z, to.position.x, to.position.z, obstacle)) {
        return false;
      }
    }

    return true;
  }

  private hasLineOfSight(from: Actor, to: Actor): boolean {
    return this.hasCheapLineOfSight(from, to);
  }

  private findActorById(id: string): Actor | undefined {
    return this.actors.find((actor) => actor.id === id);
  }

  private hasUsableWeapon(actor: Actor): boolean {
    return actor.inventory.weapons.some((weapon) => weapon.magAmmo > 0 || actor.inventory.ammo[weapon.definition.ammoType] > 0);
  }

  private getEquippedWeapon(actor: Actor): WeaponInstance | null {
    if (actor.inventory.mode !== 'weapon' || actor.inventory.weapons.length === 0) {
      return null;
    }
    const index = clamp(actor.inventory.weaponIndex, 0, WEAPON_DEFINITIONS.length - 1);
    actor.inventory.weaponIndex = index;
    return this.getWeaponForSlot(actor, index);
  }

  private getAvailableBuildMaterial(actor: Actor): MaterialType | null {
    for (const materialType of MATERIAL_PRIORITY) {
      if (actor.inventory.materials[materialType] >= BUILD_COST) {
        return materialType;
      }
    }
    return null;
  }

  private isBuildMode(): boolean {
    return this.buildMode;
  }

  private setBuildPieceType(pieceType: BuildPieceType): void {
    this.selectedBuildPiece = pieceType;
    this.ensurePreviewMesh();
  }

  private isStormActive(): boolean {
    return this.matchTime >= STORM_START_DELAY;
  }

  private getSafeZoneObjective(): { center: THREE.Vector3; radius: number } {
    if (!this.isStormActive()) {
      return {
        center: this.storm.targetCenter,
        radius: this.storm.targetRadius
      };
    }

    if (this.storm.mode === 'done') {
      return {
        center: this.storm.currentCenter,
        radius: this.storm.currentRadius
      };
    }

    return {
      center: this.storm.targetCenter,
      radius: this.storm.targetRadius
    };
  }

  private getStormPressure(position: THREE.Vector3): number {
    if (!this.isStormActive()) {
      return 0;
    }

    const currentMargin = this.storm.currentRadius - horizontalDistance(position, this.storm.currentCenter);
    if (currentMargin < 0) {
      return 1;
    }

    const objective = this.getSafeZoneObjective();
    const objectiveMargin = objective.radius - horizontalDistance(position, objective.center);
    if (this.storm.mode === 'shrink') {
      return clamp((72 - currentMargin) / 72, 0, 1);
    }

    return clamp((36 - objectiveMargin) / 36, 0, 1);
  }

  private shouldRotateToSafeZone(position: THREE.Vector3): boolean {
    if (!this.isStormActive()) {
      return false;
    }

    if (this.isOutsideStorm(position)) {
      return true;
    }

    const objective = this.getSafeZoneObjective();
    const distanceToTarget = horizontalDistance(position, objective.center);
    const phase = STORM_PHASES[Math.min(this.storm.phaseIndex, STORM_PHASES.length - 1)];
    const pauseProgress = this.storm.mode === 'pause'
      ? clamp(this.storm.timer / Math.max(0.001, phase?.pauseDuration ?? 1), 0, 1)
      : 1;
    const rotateBuffer = this.storm.mode === 'shrink'
      ? 14
      : THREE.MathUtils.lerp(34, 18, pauseProgress);

    return distanceToTarget > Math.max(6, objective.radius - rotateBuffer);
  }

  private getSafeZoneDestination(position: THREE.Vector3): THREE.Vector3 {
    const objective = this.getSafeZoneObjective();
    const desired = clampToCircle(position, objective.center, Math.max(6, objective.radius - 12));
    if (horizontalDistance(position, desired) < 2) {
      return objective.center.clone();
    }
    return desired;
  }

  private isOutsideStorm(position: THREE.Vector3): boolean {
    if (!this.isStormActive()) {
      return false;
    }

    return horizontalDistance(position, this.storm.currentCenter) > this.storm.currentRadius;
  }

  private findNearestResource(position: THREE.Vector3, maxDistance: number): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bestDistanceSquared = maxDistance * maxDistance;

    for (const node of this.resourceNodes) {
      const dx = position.x - node.position.x;
      const dz = position.z - node.position.z;
      const distanceSquared = (dx * dx) + (dz * dz);
      if (distanceSquared < bestDistanceSquared) {
        bestDistanceSquared = distanceSquared;
        best = node;
      }
    }

    return best;
  }

  private findNearestBuildPiece(position: THREE.Vector3, maxDistance: number): BuildPiece | null {
    let best: BuildPiece | null = null;
    let bestDistanceSquared = maxDistance * maxDistance;

    for (const piece of this.buildPieces) {
      const dx = position.x - piece.position.x;
      const dz = position.z - piece.position.z;
      const distanceSquared = (dx * dx) + (dz * dz);
      if (distanceSquared < bestDistanceSquared) {
        bestDistanceSquared = distanceSquared;
        best = piece;
      }
    }

    return best;
  }

  private findHarvestTarget(actor: Actor): HarvestTarget | null {
    const origin = actor.kind === 'player'
      ? this.camera.position.clone()
      : actor.position.clone().add(new THREE.Vector3(0, PLAYER_EYE_HEIGHT, 0));
    const aimDirection = actor.kind === 'player' ? this.getAimDirection() : yawToDirection(actor.yaw);
    this.raycaster.set(origin, aimDirection);
    this.raycaster.far = HARVEST_DISTANCE + 1.4;
    const hits = this.raycaster.intersectObjects(this.raycastTargets, true);

    for (const hit of hits) {
      const hitKind = hit.object.userData.kind as string | undefined;
      const ref = hit.object.userData.ref as Actor | ResourceNode | BuildPiece | null | undefined;
      if (hitKind === 'actor' && ref && (ref as Actor).id === actor.id) {
        continue;
      }
      if (hitKind === 'resource' && ref) {
        return { kind: 'resource', node: ref as ResourceNode };
      }
      if (hitKind === 'build' && ref) {
        return { kind: 'build', piece: ref as BuildPiece };
      }
      if (hitKind === 'static') {
        return null;
      }
    }

    const resource = this.findNearestResource(actor.position, HARVEST_DISTANCE);
    const buildPiece = this.findNearestBuildPiece(actor.position, HARVEST_DISTANCE);
    const options: HarvestTarget[] = [];
    if (resource) {
      options.push({ kind: 'resource', node: resource });
    }
    if (buildPiece) {
      options.push({ kind: 'build', piece: buildPiece });
    }

    let best: HarvestTarget | null = null;
    let bestDistance = HARVEST_DISTANCE;
    for (const option of options) {
      const position = option.kind === 'resource' ? option.node.position : option.piece.position;
      const distance = horizontalDistance(actor.position, position);
      if (distance >= bestDistance) {
        continue;
      }

      if (actor.kind === 'player') {
        const toTarget = position.clone().sub(actor.position).setY(0);
        if (toTarget.lengthSq() > 0.0001) {
          toTarget.normalize();
          if (aimDirection.dot(toTarget) < 0.15) {
            continue;
          }
        }
      }

      bestDistance = distance;
      best = option;
    }

    return best;
  }

  private weaponScore(definition: WeaponDefinition): number {
    return (definition.damage * definition.pellets) / definition.fireInterval;
  }

  private findWeakestWeaponIndex(weapons: WeaponInstance[]): number {
    let index = 0;
    let worstScore = Number.POSITIVE_INFINITY;

    for (let i = 0; i < weapons.length; i += 1) {
      const score = this.weaponScore(weapons[i].definition);
      if (score < worstScore) {
        worstScore = score;
        index = i;
      }
    }

    return index;
  }

  private totalMaterials(materials: Record<MaterialType, number>): number {
    return materials.wood + materials.stone + materials.metal;
  }

  private giveBotStarterLoadout(actor: Actor): void {
    const rifle = WEAPON_DEFINITIONS[0];
    actor.inventory.weapons.push({
      definition: rifle,
      magAmmo: Math.min(BOT_STARTER_RIFLE_AMMO, rifle.magSize)
    });
    this.sortWeaponsByHotbarOrder(actor);
    actor.inventory.mode = 'weapon';
    actor.inventory.weaponIndex = this.getWeaponSlotIndexById(rifle.id);
    actor.inventory.ammo[rifle.ammoType] = 0;
  }

  private getMovementMultiplier(position: THREE.Vector3): number {
    if (this.islandTerrain && this.islandTerrain.sampleHeight(position.x, position.z) <= 0.15) {
      return WATER_MOVE_MULTIPLIER;
    }

    for (const zone of this.waterZones) {
      if (this.isPointInWater(position, 0, zone)) {
        return zone.moveMultiplier;
      }
    }

    return 1;
  }

  private isPointInWater(point: THREE.Vector3, padding = 0, zoneOverride?: WaterZone): boolean {
    if (this.islandTerrain && this.islandTerrain.sampleHeight(point.x, point.z) <= (0.15 + padding * 0.1)) {
      return true;
    }

    const zones = zoneOverride ? [zoneOverride] : this.waterZones;
    for (const zone of zones) {
      const dx = point.x - zone.center.x;
      const dz = point.z - zone.center.z;
      const cos = Math.cos(-zone.rotation);
      const sin = Math.sin(-zone.rotation);
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      const radiusX = zone.radiusX + padding;
      const radiusZ = zone.radiusZ + padding;
      const ellipse = ((localX * localX) / (radiusX * radiusX)) + ((localZ * localZ) / (radiusZ * radiusZ));
      if (ellipse <= 1) {
        return true;
      }
    }

    return false;
  }

  private createBuildMesh(pieceType: BuildPieceType, color: number, transparent: boolean): THREE.Mesh {
    const mesh = new THREE.Mesh(createBuildGeometry(pieceType), createBuildMaterial(color, transparent));
    mesh.userData.pieceType = pieceType;
    return mesh;
  }

  private syncViewModel(force: boolean): void {
    if (!this.player) {
      this.viewModelRoot.visible = false;
      return;
    }

    const equippedWeapon = this.getEquippedWeapon(this.player);
    const nextKey = !this.player.alive
      ? 'hidden'
      : this.isBuildMode()
        ? `build-${this.selectedBuildPiece}`
        : this.player.inventory.mode === 'weapon' && equippedWeapon
          ? equippedWeapon.definition.id
          : 'harvest';

    if (force || nextKey !== this.currentViewModelKey) {
      if (this.viewModelItem.parent) {
        this.viewModelRoot.remove(this.viewModelItem);
      }
      this.disposeObject(this.viewModelItem);
      this.viewModelItem = nextKey === 'hidden'
        ? new THREE.Group()
        : this.createViewModelMesh(nextKey, equippedWeapon?.definition ?? null);
      this.viewModelRoot.add(this.viewModelItem);
      this.currentViewModelKey = nextKey;
    }

    this.viewModelRoot.visible = this.player.alive && this.isFirstPersonView();
    if (!this.player.alive || !this.isFirstPersonView()) {
      return;
    }

    const bobX = Math.sin(this.viewModelBobTime * 1.9) * 0.028 * this.viewModelMoveBlend;
    const bobY = Math.abs(Math.cos(this.viewModelBobTime * 3.8)) * 0.026 * this.viewModelMoveBlend;
    const reloadTilt = this.player.reloadTimer > 0
      ? Math.sin(this.matchTime * 11) * 0.04 + 0.18
      : 0;

    this.viewModelItem.position.set(
      bobX + this.viewModelSway.x * 1.6,
      bobY + this.viewModelSway.y * 1.6 - this.viewModelKick * 0.22,
      this.viewModelKick * 0.42
    );
    this.viewModelItem.rotation.set(
      0.02 + this.viewModelSway.y * 2.2 + reloadTilt,
      0.06 + this.viewModelSway.x * 1.8 - reloadTilt * 0.35,
      -0.04 - this.viewModelSway.x * 3.2
    );

    const muzzleFlash = this.viewModelItem.getObjectByName('muzzleFlash');
    if (muzzleFlash) {
      muzzleFlash.visible = this.muzzleFlashTime > 0;
      if (muzzleFlash instanceof THREE.Mesh) {
        muzzleFlash.scale.setScalar(0.75 + this.muzzleFlashTime * 2.2);
      }
    }
  }

  private createViewModelMesh(key: string, weapon: WeaponDefinition | null): THREE.Group {
    const root = new THREE.Group();
    const sleeveMaterial = new THREE.MeshStandardMaterial({ color: 0x29384a, roughness: 0.74 });
    const gloveMaterial = new THREE.MeshStandardMaterial({ color: 0xf1d0b2, roughness: 0.9 });

    const makeArm = (x: number, y: number, z: number, rotZ: number): void => {
      const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.2), sleeveMaterial);
      forearm.position.set(x, y, z);
      forearm.rotation.z = rotZ;

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), gloveMaterial);
      hand.position.set(x, y - 0.3, z - 0.04);

      root.add(forearm, hand);
    };

    makeArm(0.32, -0.04, -0.02, -0.42);
    makeArm(-0.02, -0.1, -0.36, 0.32);

    if (key === 'harvest') {
      root.add(this.createHarvestToolMesh());
      return root;
    }

    if (key.startsWith('build-')) {
      root.add(this.createBuildToolMesh());
      return root;
    }

    if (weapon) {
      const gun = this.createWeaponDisplayModel(weapon, 'view');
      gun.position.set(0.1, -0.22, -0.2);
      gun.rotation.y = Math.PI;
      root.add(gun);
    }

    return root;
  }

  private createHarvestToolMesh(): THREE.Group {
    const tool = new THREE.Group();
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.04, 1.78, 8),
      new THREE.MeshStandardMaterial({ color: 0x7b4d2c, roughness: 0.94 })
    );
    stick.position.set(0.1, -0.16, -0.62);
    stick.rotation.z = 0.66;
    tool.add(stick);
    return tool;
  }

  private createBuildToolMesh(): THREE.Group {
    const tool = new THREE.Group();

    const tablet = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.48, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x5bc6ff, emissive: 0x1a6587, emissiveIntensity: 0.45, roughness: 0.22, metalness: 0.18 })
    );
    tablet.position.set(0.06, -0.04, -0.5);
    tablet.rotation.set(0.3, -0.18, 0.12);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.56, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x202b39, roughness: 0.65, metalness: 0.25 })
    );
    frame.position.copy(tablet.position);
    frame.rotation.copy(tablet.rotation);

    const stylus = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8),
      new THREE.MeshStandardMaterial({ color: 0xffb454, roughness: 0.34, metalness: 0.62 })
    );
    stylus.position.set(0.4, -0.18, -0.26);
    stylus.rotation.z = 0.78;

    tool.add(frame, tablet, stylus);
    return tool;
  }

  private createWeaponDisplayModel(weapon: WeaponDefinition, variant: 'pickup' | 'view'): THREE.Group {
    const group = new THREE.Group();
    const mainColor = weapon.color;
    const metalColor = variant === 'view' ? 0xd7e1ea : 0xc6d2dd;
    const darkColor = 0x25303a;

    const bodyLength = weapon.id === 'auto-shotgun' ? 1.08 : weapon.id === 'tactical-smg' ? 0.88 : 1.16;
    const barrelLength = weapon.id === 'auto-shotgun' ? 1.12 : weapon.id === 'tactical-smg' ? 0.72 : 1.28;
    const stockLength = weapon.id === 'tactical-smg' ? 0.42 : 0.62;

    const receiver = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.24, bodyLength),
      new THREE.MeshStandardMaterial({ color: mainColor, roughness: 0.38, metalness: 0.38 })
    );
    receiver.position.z = -0.08;

    const stock = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.18, stockLength),
      new THREE.MeshStandardMaterial({ color: darkColor, roughness: 0.7, metalness: 0.18 })
    );
    stock.position.set(0, -0.02, bodyLength * 0.5 + stockLength * 0.3);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, barrelLength, 12),
      new THREE.MeshStandardMaterial({ color: metalColor, roughness: 0.22, metalness: 0.9 })
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0.01, 0.03, -bodyLength * 0.5 - barrelLength * 0.45);

    const grip = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.38, 0.16),
      new THREE.MeshStandardMaterial({ color: darkColor, roughness: 0.82 })
    );
    grip.position.set(0, -0.23, 0.06);
    grip.rotation.x = -0.28;

    const magazine = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, weapon.id === 'tactical-smg' ? 0.34 : 0.28, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x394551, roughness: 0.62, metalness: 0.32 })
    );
    magazine.position.set(0, -0.2, weapon.id === 'tactical-smg' ? -0.1 : 0.05);
    magazine.rotation.x = weapon.id === 'tactical-smg' ? -0.08 : -0.18;

    const frontGrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.22, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x2e3742, roughness: 0.76 })
    );
    frontGrip.position.set(0, -0.14, -bodyLength * 0.3);

    group.add(receiver, stock, barrel, grip, magazine, frontGrip);

    if (weapon.id === 'ranger-rifle') {
      const scope = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.42, 12),
        new THREE.MeshStandardMaterial({ color: 0x12181f, roughness: 0.5, metalness: 0.72 })
      );
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.16, -0.14);
      group.add(scope);
    }

    if (weapon.id === 'auto-shotgun') {
      const pump = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.16, 0.34),
        new THREE.MeshStandardMaterial({ color: 0x8a643c, roughness: 0.82 })
      );
      pump.position.set(0, -0.04, -0.56);
      group.add(pump);
    }

    if (variant === 'view') {
      const muzzleFlash = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshStandardMaterial({ color: 0xffd18a, emissive: 0xff9c45, emissiveIntensity: 0.95, roughness: 0.25 })
      );
      muzzleFlash.name = 'muzzleFlash';
      muzzleFlash.visible = false;
      muzzleFlash.position.set(0.01, 0.03, -bodyLength * 0.5 - barrelLength * 0.92);
      group.add(muzzleFlash);
    } else {
      // Each visible floor weapon costs one model draw, even with dozens
      // of additional pickups placed around the island.
      const parts = group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
      const geometries = parts.map((part) => {
        part.updateMatrix();
        const geometry = part.geometry.applyMatrix4(part.matrix);
        const colors = new Float32Array(geometry.attributes.position.count * 3);
        for (let i = 0; i < colors.length; i += 3) part.material.color.toArray(colors, i);
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return geometry;
      });
      const model = new THREE.Mesh(mergeGeometries(geometries), new THREE.MeshLambertMaterial({ vertexColors: true }));
      for (const part of parts) {
        part.geometry.dispose();
        part.material.dispose();
      }
      group.clear().add(model);
    }

    return group;
  }

  private getShotVisualOrigin(actor: Actor): THREE.Vector3 {
    if (actor.kind !== 'player') {
      return this.tempVectorF.copy(actor.position).setY(actor.position.y + PLAYER_EYE_HEIGHT);
    }

    if (!this.isFirstPersonView()) {
      const right = this.tempVectorG.set(Math.sin(actor.yaw + Math.PI * 0.5), 0, Math.cos(actor.yaw + Math.PI * 0.5));
      return this.tempVectorF.copy(actor.position)
        .add(this.tempVectorH.set(0, 1.62, 0))
        .addScaledVector(right, 0.44);
    }

    this.camera.updateMatrixWorld(true);
    this.viewModelRoot.updateMatrixWorld(true);
    const muzzle = this.viewModelItem.getObjectByName('muzzleFlash');
    if (muzzle) {
      return muzzle.getWorldPosition(this.tempVectorF);
    }

    return this.tempVectorF.copy(this.camera.position);
  }

  private createShotEffect(origin: THREE.Vector3, impactPoint: THREE.Vector3, color: number): void {
    if (this.shotEffects.length >= this.maxShotEffects) {
      const oldest = this.shotEffects.shift();
      if (oldest) {
        this.effectsGroup.remove(oldest.group);
        this.disposeObject(oldest.group);
      }
    }

    const group = new THREE.Group();
    const lineMaterial = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([origin.clone(), impactPoint.clone()]),
      lineMaterial
    );
    line.frustumCulled = false;

    const sparkMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff1c9,
      emissive: color,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 1,
      roughness: 0.28,
      metalness: 0.16
    });
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), sparkMaterial);
    spark.position.copy(impactPoint);

    group.add(line, spark);
    this.effectsGroup.add(group);
    this.shotEffects.push({
      group,
      lineMaterial,
      sparkMaterial,
      timeRemaining: 0.12,
      duration: 0.12
    });
  }

  private bindNetworkEvents(): void {
    if (!this.networkClient) {
      return;
    }

    this.networkClient.setCallbacks(createFortLiteNetworkCallbacks({
      client: this.networkClient,
      interpolator: this.interpolator,
      predictor: this.predictor,
      audio: this.options.audio,
      hud: this.hud,
      getPlayer: () => this.player,
      getStorm: () => this.storm,
      getCameraYaw: () => this.cameraYaw,
      getMatchTime: () => this.matchTime,
      getPlayerDamageSoundCooldown: () => this.playerDamageSoundCooldown,
      setPlayerDamageSoundCooldown: (value) => {
        this.playerDamageSoundCooldown = value;
      },
      getSpectatingTargetId: () => this.spectatingTargetId,
      setSpectatingTargetId: (value) => {
        this.spectatingTargetId = value;
      },
      findActorById: (id) => this.findActorById(id) ?? null,
      startSpectating: () => this.startSpectating(),
      showMessage: (text, duration) => this.showMessage(text, duration),
      createShotEffect: (origin, impact, color) => this.createShotEffect(origin, impact, color),
      updateStormVisuals: () => this.updateStormVisuals(),
      syncBuildSnapshots: (builds) => this.syncBuildSnapshots(builds),
      syncLootSnapshots: (loot) => this.syncLootSnapshots(loot),
      findBuildPiece: (id) => this.buildPieces.find((piece) => piece.id === id) ?? null,
      buildPieceExists: (id) => this.buildPieces.some((piece) => piece.id === id),
      addBuildPiece: (pieceType, materialType, position, yaw, id) => this.addBuildPiece(pieceType, materialType, position, yaw, id),
      damageBuildPiece: (piece, damage) => this.damageBuildPiece(piece, damage),
      removeLootById: (id) => {
        const pickup = this.loot.find((item) => item.id === id);
        if (pickup) {
          this.loot = this.loot.filter((item) => item.id !== id);
          this.lootGroup.remove(pickup.mesh);
          this.disposeObject(pickup.mesh);
        }
      },
      endMatch: (title, subtitle, won, result, showEndScreen) => this.endMatch(title, subtitle, won, result, showEndScreen)
    }));
  }

  private getOrCreateRemoteActor(id: string, name: string, isBot: boolean, initialPos: [number, number, number]): Actor {
    let actor = this.actors.find((a) => a.id === id);
    if (actor) {
      return actor;
    }

    const pos = new THREE.Vector3(initialPos[0], initialPos[1], initialPos[2]);
    const color = isBot ? 0xef4444 : 0x3b82f6;
    const accent = isBot ? 0xf97316 : 0x60a5fa;

    actor = this.createActor(
      isBot ? 'bot' : 'player',
      pos,
      color,
      accent,
      this.actors.length,
      pos
    );
    actor.id = id;
    actor.name = name;
    this.actors.push(actor);
    return actor;
  }

  private updateRemoteActorsFromInterpolation(): void {
    if (!this.networkClient) {
      return;
    }

    const localId = this.networkClient.playerId || '';
    const interpolated = this.interpolator.getInterpolatedActors(Date.now(), localId);

    for (const [id, data] of interpolated.players) {
      const actor = this.getOrCreateRemoteActor(id, id.slice(0, 8), false, data.position);
      this.applyInterpolatedState(actor, data);
    }

    for (const [id, data] of interpolated.bots) {
      const actor = this.getOrCreateRemoteActor(id, `Bot ${id.slice(-3)}`, true, data.position);
      this.applyInterpolatedState(actor, data);
    }
  }

  private applyInterpolatedState(actor: Actor, data: InterpolatedActor): void {
    actor.position.set(data.position[0], data.position[1], data.position[2]);
    actor.yaw = data.yaw;
    actor.health = data.health;
    actor.maxHealth = data.maxHealth;
    actor.alive = data.alive;
    actor.group.visible = actor.alive;
    actor.group.position.copy(actor.position);
    actor.group.rotation.y = actor.yaw;

    actor.parachuteGroup.visible = data.spawnState === 'skydive' || data.spawnState === 'gliding';

    const hpRatio = clamp(actor.health / Math.max(1, actor.maxHealth), 0, 1);
    actor.healthBarFill.scale.x = hpRatio;
    actor.healthBarRoot.visible = actor.alive && actor.health < actor.maxHealth;

    if (data.currentWeaponId && data.currentWeaponId !== actor.heldItemKey) {
      const def = WEAPON_DEFINITIONS.find((w) => w.id === data.currentWeaponId);
      if (def) {
        if (actor.heldItemMesh) {
          this.disposeObject(actor.heldItemMesh);
          actor.heldItemMesh = null;
        }
        const gun = this.createWeaponDisplayModel(def, 'pickup');
        gun.scale.setScalar(0.78);
        gun.rotation.set(0.22, Math.PI * 0.95, 0.08);
        actor.heldItemRoot.add(gun);
        actor.heldItemMesh = gun;
        actor.heldItemKey = data.currentWeaponId;
      }
    } else if (!data.currentWeaponId && actor.heldItemKey !== 'hidden') {
      if (actor.heldItemMesh) {
        this.disposeObject(actor.heldItemMesh);
        actor.heldItemMesh = null;
      }
      actor.heldItemKey = 'hidden';
    }
  }

  private syncBuildSnapshots(builds: BuildSnapshot[]): void {
    const serverIds = new Set(builds.map((b) => b.id));

    for (let i = this.buildPieces.length - 1; i >= 0; i -= 1) {
      const piece = this.buildPieces[i];
      if (!serverIds.has(piece.id)) {
        this.damageBuildPiece(piece, 9999);
      }
    }

    for (const snap of builds) {
      const existing = this.buildPieces.find((b) => b.id === snap.id);
      if (existing) {
        existing.health = snap.health;
      } else {
        this.addBuildPiece(snap.pieceType, snap.materialType, new THREE.Vector3(...snap.position), snap.yaw, snap.id);
      }
    }
  }

  private syncLootSnapshots(lootList: LootSnapshot[]): void {
    const serverIds = new Set(lootList.map((l) => l.id));

    for (let i = this.loot.length - 1; i >= 0; i -= 1) {
      const item = this.loot[i];
      if (!serverIds.has(item.id)) {
        this.lootGroup.remove(item.mesh);
        this.disposeObject(item.mesh);
        this.loot.splice(i, 1);
      }
    }

    const existingIds = new Set(this.loot.map((item) => item.id));
    for (const snapshot of lootList) {
      if (existingIds.has(snapshot.id)) {
        continue;
      }

      const position = new THREE.Vector3(...snapshot.position);
      switch (snapshot.kind) {
        case 'weapon': {
          const weapon = WEAPON_DEFINITIONS.find((candidate) => candidate.id === snapshot.itemId);
          if (weapon) {
            this.createWeaponPickup(position, weapon, snapshot.id.startsWith('field_weapon_'), snapshot.id);
          }
          break;
        }
        case 'ammo':
          this.createAmmoPickup(position, 'light', snapshot.amount ?? 30, snapshot.id);
          break;
        case 'material':
          this.createMaterialPickup(position, 'wood', snapshot.amount ?? 30, snapshot.id);
          break;
        case 'medkit':
          this.createMedkitPickup(position, snapshot.id);
          break;
      }
      existingIds.add(snapshot.id);
    }
  }

  private startSpectating(): void {
    this.spectatingTargetId = this.spectatingTargetId ?? this.findNextLivingActor(null)?.id ?? null;
    const target = this.spectatingTargetId ? this.findActorById(this.spectatingTargetId) : null;
    this.hud.setSpectating(target?.name || target?.id || 'Eliminated');
  }

  private findNextLivingActor(currentId: string | null): Actor | null {
    const living = this.actors.filter((a) => a.alive && a !== this.player);
    if (living.length === 0) {
      return null;
    }
    if (!currentId) {
      return living[0];
    }
    const idx = living.findIndex((a) => a.id === currentId);
    if (idx < 0) {
      return living[0];
    }
    return living[(idx + 1) % living.length];
  }

  private cycleSpectatorTarget(): void {
    const next = this.findNextLivingActor(this.spectatingTargetId);
    if (next) {
      this.spectatingTargetId = next.id;
      this.hud.setSpectating(next.name || next.id);
    }
  }

  private makeWallObstacle(position: THREE.Vector3, yaw: number, mesh: THREE.Mesh): ObstacleBox {
    const footprint = getBuildFootprint('wall', yaw);
    return {
      minX: position.x - footprint.width * 0.5,
      maxX: position.x + footprint.width * 0.5,
      minZ: position.z - footprint.depth * 0.5,
      maxZ: position.z + footprint.depth * 0.5,
      height: position.y + footprint.height * 0.5,
      mesh
    };
  }

  private applyWeaponSpread(direction: THREE.Vector3, spread: number, playerOwned: boolean): THREE.Vector3 {
    const result = this.tempVectorH.copy(direction);
    const spreadMultiplier = playerOwned ? 0.85 : 1.1;
    const angleX = this.rng.range(-1, 1) * spread * spreadMultiplier;
    const angleY = this.rng.range(-1, 1) * spread * spreadMultiplier;
    result.x += angleX;
    result.y += angleY;
    result.z += this.rng.range(-1, 1) * spread * (playerOwned ? 0.25 : 0.28);
    return result.normalize();
  }

  private spawnStarterLoadout(spawn: THREE.Vector3): void {
    const towardCenter = WORLD_CENTER.clone().sub(spawn).setY(0);
    if (towardCenter.lengthSq() < 0.01) {
      towardCenter.set(0, 0, -1);
    } else {
      towardCenter.normalize();
    }

    const right = new THREE.Vector3(towardCenter.z, 0, -towardCenter.x);
    for (const [index, side] of [0, -1, 1].entries()) {
      const target = spawn.clone().addScaledVector(towardCenter, PLAYER_STARTER_LOOT_OFFSET)
        .addScaledVector(right, side * 5.1);
      const point = findOpenLootPoint(target.x, target.z, this.isOpenFieldLoot, 12);
      if (point) this.createWeaponPickup(new THREE.Vector3(point.x, 0, point.z), WEAPON_DEFINITIONS[index], true);
    }
    const material = spawn.clone().addScaledVector(right, -PLAYER_STARTER_LOOT_OFFSET * 0.78);
    const point = findOpenLootPoint(material.x, material.z, this.isOpenFieldLoot, 8);
    if (point) this.createMaterialPickup(new THREE.Vector3(point.x, 0, point.z), 'stone', 24);
  }

  private generateParticipantSpawns(count: number, teamSize: number): THREE.Vector3[] {
    if (teamSize <= 1) {
      return this.generateSoloParticipantSpawns(count);
    }

    const teamCount = Math.ceil(count / teamSize);
    const anchors = this.generateSoloParticipantSpawns(teamCount);
    const spawns: THREE.Vector3[] = [];

    for (let teamIndex = 0; teamIndex < anchors.length; teamIndex += 1) {
      const anchor = anchors[teamIndex];
      const towardCenter = WORLD_CENTER.clone().sub(anchor).setY(0);
      if (towardCenter.lengthSq() < 0.01) {
        towardCenter.set(0, 0, -1);
      } else {
        towardCenter.normalize();
      }

      const side = new THREE.Vector3(towardCenter.z, 0, -towardCenter.x);
      const preferredOffsets = [-2.8, 2.8];

      for (let memberIndex = 0; memberIndex < teamSize && spawns.length < count; memberIndex += 1) {
        let candidate = anchor.clone().addScaledVector(side, preferredOffsets[memberIndex % preferredOffsets.length]);
        candidate = clampToCircle(candidate, WORLD_CENTER, MAP_RADIUS - PLAYER_SPAWN_PADDING - 1);

        if (!this.isSpawnPointClear(candidate, spawns, 3.2)) {
          candidate = this.findTeammateSpawnPoint(anchor, spawns);
        }

        spawns.push(candidate);
      }
    }

    return spawns;
  }

  private generateSoloParticipantSpawns(count: number): THREE.Vector3[] {
    const spawns: THREE.Vector3[] = [];
    const angleOffset = this.rng.range(0, Math.PI * 2);

    for (let i = 0; i < count; i += 1) {
      let bestCandidate: THREE.Vector3 | null = null;
      let bestDistance = -1;

      for (let attempt = 0; attempt < 36; attempt += 1) {
        const angle = angleOffset + (i / count) * Math.PI * 2 + this.rng.range(-0.18, 0.18);
        const radius = this.rng.range(MAP_RADIUS * 0.34, MAP_RADIUS - 18);
        const candidate = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);

        if (!this.isSpawnPointClear(candidate, spawns, PLAYER_SPAWN_SEPARATION)) {
          continue;
        }

        let nearest = 999;
        for (const spawn of spawns) {
          nearest = Math.min(nearest, horizontalDistance(candidate, spawn));
        }

        if (nearest > bestDistance) {
          bestDistance = nearest;
          bestCandidate = candidate;
        }
      }

      if (!bestCandidate) {
        for (let attempt = 0; attempt < 160; attempt += 1) {
          const candidate = randomPointInCircle(this.rng, MAP_RADIUS - 18);
          if (this.isSpawnPointClear(candidate, spawns, PLAYER_SPAWN_SEPARATION * 0.82)) {
            bestCandidate = candidate;
            break;
          }
        }
      }

      spawns.push(bestCandidate ?? new THREE.Vector3(Math.cos((i / count) * Math.PI * 2) * 88, 0, Math.sin((i / count) * Math.PI * 2) * 88));
    }

    return spawns;
  }

  private findTeammateSpawnPoint(anchor: THREE.Vector3, existingSpawns: THREE.Vector3[]): THREE.Vector3 {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const angle = this.rng.range(0, Math.PI * 2);
      const radius = this.rng.range(2.2, 5.2);
      const candidate = clampToCircle(
        anchor.clone().add(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius)),
        WORLD_CENTER,
        MAP_RADIUS - PLAYER_SPAWN_PADDING - 1
      );
      if (this.isSpawnPointClear(candidate, existingSpawns, 2.8)) {
        return candidate;
      }
    }

    return clampToCircle(
      anchor.clone().add(new THREE.Vector3(this.rng.range(-3.2, 3.2), 0, this.rng.range(-3.2, 3.2))),
      WORLD_CENTER,
      MAP_RADIUS - PLAYER_SPAWN_PADDING - 1
    );
  }

  private isSpawnPointClear(point: THREE.Vector3, existingSpawns: THREE.Vector3[], minDistance: number): boolean {
    if (horizontalDistance(WORLD_CENTER, point) > MAP_RADIUS - PLAYER_SPAWN_PADDING) {
      return false;
    }

    if (!this.isPointClear(point, PLAYER_SPAWN_PADDING)) {
      return false;
    }

    if (this.isBlockedAt(point, ACTOR_RADIUS + 1.2, PLAYER_EYE_HEIGHT + 0.5)) {
      return false;
    }

    for (const spawn of existingSpawns) {
      if (horizontalDistance(point, spawn) < minDistance) {
        return false;
      }
    }

    for (const node of this.resourceNodes) {
      if (horizontalDistance(point, node.position) < 4.2) {
        return false;
      }
    }

    return true;
  }

  private findFreePoint(maxRadius: number, padding: number): THREE.Vector3 {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const point = randomPointInCircle(this.rng, maxRadius);
      if (this.isPointClear(point, padding)) {
        return point;
      }
    }

    return new THREE.Vector3(this.rng.range(-maxRadius, maxRadius), 0, this.rng.range(-maxRadius, maxRadius));
  }

  private isPointClear(point: THREE.Vector3, padding: number): boolean {
    if (this.isPointInWater(point, padding * 0.4)) {
      return false;
    }

    for (const surface of this.walkableSurfaces) {
      if (
        point.x > surface.minX - padding &&
        point.x < surface.maxX + padding &&
        point.z > surface.minZ - padding &&
        point.z < surface.maxZ + padding
      ) {
        return false;
      }
    }

    for (const obstacle of this.staticObstacles) {
      if (
        point.x > obstacle.minX - padding &&
        point.x < obstacle.maxX + padding &&
        point.z > obstacle.minZ - padding &&
        point.z < obstacle.maxZ + padding
      ) {
        return false;
      }
    }

    for (const spawn of this.participantSpawns) {
      if (horizontalDistance(point, spawn) < padding + 1.5) {
        return false;
      }
    }

    return true;
  }

  private makeCirclePoints(radius: number, segments: number): THREE.Vector3[] {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
    }
    return points;
  }

  private tagTarget(object: THREE.Object3D, kind: string, ref: unknown): void {
    object.traverse((child) => {
      child.userData.kind = kind;
      child.userData.ref = ref;
    });
  }

  private removeRaycastTarget(target: THREE.Object3D): void {
    this.raycastTargets = this.raycastTargets.filter((entry) => entry !== target);
  }

  private removeCameraObstacle(target: THREE.Object3D): void {
    this.cameraObstacles = this.cameraObstacles.filter((entry) => entry !== target);
  }

  private isPointerLocked(): boolean {
    return document.pointerLockElement === this.renderer.domElement;
  }

  private getKeyboardToken(event: KeyboardEvent): string | null {
    if (event.key.length === 1) {
      return event.key.toLowerCase();
    }

    return null;
  }

  private readonly handleResize = (): void => {
    const width = this.root.clientWidth;
    const height = this.root.clientHeight;
    this.camera.aspect = Math.max(1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.resolutionController.ratio);
    this.renderer.setSize(width, height, false);
  };

  getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    this.applyGraphicsQuality(quality);
  }

  private applyGraphicsQuality(quality: GraphicsQuality): void {
    const profile = getFortLiteQualityProfile(quality, window.devicePixelRatio || 1);
    const worldBudget = getFortLiteWorldRenderBudget(quality, MAP_RADIUS);
    this.sun.castShadow = quality !== 'low';
    this.renderer.shadowMap.enabled = this.sun.castShadow;
    const shadowSize = quality === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.sun.shadow.mapSize.setScalar(shadowSize);
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.maxShotEffects = profile.maxShotEffects;
    this.maxLandingDustEffects = profile.maxLandingDustEffects;
    // Keep the inexpensive low/medium presets color-graded too. The previous
    // no-tone-mapping path made the low preset look washed out and overly soft.
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = profile.toneMappingExposure;
    if (this.camera.far !== worldBudget.cameraFar) {
      this.camera.far = worldBudget.cameraFar;
      this.camera.updateProjectionMatrix();
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = 1.732 / worldBudget.fogDistance;
    }
    if (this.skyDome) {
      this.skyDome.scale.setScalar(worldBudget.skyRadius / (MAP_RADIUS * 2.2));
    }
    this.resolutionController.reset(quality, window.devicePixelRatio || 1);
    this.applyRendererResolution();
    this.updateLowQualityActorRenderBudget();
  }

  private applyRendererResolution(): void {
    this.renderer.setPixelRatio(this.resolutionController.ratio);
    this.renderer.setSize(this.root.clientWidth, this.root.clientHeight, false);
  }

  private shouldUseCameraCollision(): boolean {
    return this.graphicsQuality === 'high';
  }

  private shouldRenderShotEffects(actor: Actor): boolean {
    if (actor.kind === 'player') {
      return true;
    }

    if (this.graphicsQuality === 'high') {
      return horizontalDistance(actor.position, this.player.position) < BOT_MID_PRIORITY_DISTANCE;
    }

    if (this.graphicsQuality === 'medium') {
      return horizontalDistance(actor.position, this.player.position) < BOT_NEAR_PRIORITY_DISTANCE;
    }

    return false;
  }

  private isHighPriorityBot(actor: Actor): boolean {
    const brain = actor.ai;
    if (!brain || actor.spawnState !== 'grounded') {
      return true;
    }

    if (brain.state === 'engage' || Boolean(brain.targetActorId)) {
      return true;
    }

    if (actor.health < actor.maxHealth * 0.55) {
      return true;
    }

    if (this.shouldRotateToSafeZone(actor.position)) {
      return true;
    }

    return horizontalDistance(actor.position, this.player.position) < BOT_NEAR_PRIORITY_DISTANCE;
  }

  private getBotSimulationStep(actor: Actor): number {
    if (this.isHighPriorityBot(actor)) {
      return 1;
    }

    if (this.graphicsQuality === 'high') {
      return 2;
    }

    const distanceToPlayer = horizontalDistance(actor.position, this.player.position);
    if (this.graphicsQuality === 'medium') {
      return distanceToPlayer < BOT_MID_PRIORITY_DISTANCE ? 2 : 4;
    }

    return distanceToPlayer < BOT_MID_PRIORITY_DISTANCE ? 3 : 6;
  }

  private getBotVisionRange(): number {
    if (this.graphicsQuality === 'low') {
      return 24;
    }
    if (this.graphicsQuality === 'medium') {
      return 32;
    }
    return 52;
  }

  private shouldUseFullBotLogic(actor: Actor): boolean {
    if (this.graphicsQuality === 'high') {
      return this.isHighPriorityBot(actor) || horizontalDistance(actor.position, this.player.position) < BOT_MID_PRIORITY_DISTANCE;
    }

    const distanceToPlayer = horizontalDistance(actor.position, this.player.position);
    if (this.graphicsQuality === 'medium') {
      return this.isHighPriorityBot(actor) || distanceToPlayer < BOT_MID_PRIORITY_DISTANCE;
    }

    return this.isHighPriorityBot(actor);
  }

  private getSimplifiedBotDecisionInterval(): number {
    if (this.graphicsQuality === 'low') {
      return this.rng.range(2.8, 4.2);
    }
    if (this.graphicsQuality === 'medium') {
      return this.rng.range(2, 3);
    }
    return this.rng.range(1.2, 1.8);
  }

  private getSimplifiedRoamDestination(origin: THREE.Vector3): THREE.Vector3 {
    const safeBias = this.getSafeZoneDestination(origin);
    const biasedPoint = origin.clone().lerp(safeBias, this.graphicsQuality === 'low' ? 0.42 : 0.3);
    biasedPoint.add(new THREE.Vector3(
      this.rng.range(-18, 18),
      0,
      this.rng.range(-18, 18)
    ));
    return clampToCircle(biasedPoint, WORLD_CENTER, MAP_RADIUS - 8);
  }

  private getDetailedActorVisualDistance(): number {
    if (this.graphicsQuality === 'low') {
      return 30;
    }
    if (this.graphicsQuality === 'medium') {
      return 48;
    }
    return 999;
  }

  private getActorRenderDistance(): number {
    if (this.graphicsQuality === 'low') {
      return 118;
    }
    if (this.graphicsQuality === 'medium') {
      return 220;
    }
    return Infinity;
  }

  private getParachuteRenderDistance(): number {
    if (this.graphicsQuality === 'low') {
      return 140;
    }
    if (this.graphicsQuality === 'medium') {
      return 280;
    }
    return Infinity;
  }

  private getLootRenderDistance(): number {
    if (this.graphicsQuality === 'low') {
      return 108;
    }
    if (this.graphicsQuality === 'medium') {
      return 240;
    }
    return Infinity;
  }

  private getResourceRenderDistance(): number {
    if (this.graphicsQuality === 'low') {
      return 130;
    }
    if (this.graphicsQuality === 'medium') {
      return 280;
    }
    return Infinity;
  }

  private shouldRenderActor(actor: Actor): boolean {
    if (actor === this.player) {
      return true;
    }

    if (!actor.alive) {
      return false;
    }

    if (this.graphicsQuality === 'low') {
      return this.lowQualityVisibleActorIds.has(actor.id);
    }

    const distanceToPlayer = horizontalDistance(actor.position, this.player.position);
    const maxDistance = actor.spawnState === 'parachuting'
      ? this.getParachuteRenderDistance()
      : this.getActorRenderDistance();
    return distanceToPlayer <= maxDistance;
  }

  private updateLowQualityActorRenderBudget(): void {
    this.lowQualityVisibleActorIds.clear();
    if (this.graphicsQuality !== 'low' || !this.player) {
      return;
    }

    const forwardX = Math.sin(this.cameraYaw);
    const forwardZ = Math.cos(this.cameraYaw);
    const candidates: Array<{ actor: Actor; score: number }> = [];

    for (const actor of this.actors) {
      if (actor === this.player || !actor.alive) {
        continue;
      }

      const dx = actor.position.x - this.player.position.x;
      const dz = actor.position.z - this.player.position.z;
      const distanceSquared = (dx * dx) + (dz * dz);
      const maxDistance = actor.spawnState === 'parachuting'
        ? this.getParachuteRenderDistance()
        : this.getActorRenderDistance();
      if (distanceSquared > maxDistance * maxDistance) {
        continue;
      }

      const distance = Math.sqrt(distanceSquared);
      const facingDot = distance > 0.001 ? ((dx * forwardX) + (dz * forwardZ)) / distance : 1;
      const behindCameraPenalty = distance > 24 && facingDot < -0.28
        ? 120
        : distance > 24 && facingDot < 0.12
          ? 26
          : 0;
      const combatPriority = actor.ai?.state === 'engage' || actor.ai?.targetActorId ? 16 : 0;
      candidates.push({ actor, score: distance + behindCameraPenalty - combatPriority });
    }

    candidates.sort((a, b) => a.score - b.score);
    const maxVisibleActors = getFortLiteWorldRenderBudget(this.graphicsQuality, MAP_RADIUS).maxVisibleActors;
    for (let index = 0; index < candidates.length && index < maxVisibleActors; index += 1) {
      this.lowQualityVisibleActorIds.add(candidates[index].actor.id);
    }
  }

  private isLowQualityWorldPositionVisible(position: THREE.Vector3, maxDistance: number): boolean {
    if (this.graphicsQuality !== 'low') {
      return true;
    }

    const dx = position.x - this.player.position.x;
    const dz = position.z - this.player.position.z;
    const distanceSquared = (dx * dx) + (dz * dz);
    if (distanceSquared > maxDistance * maxDistance) {
      return false;
    }

    const nearbyDistance = 32;
    if (distanceSquared <= nearbyDistance * nearbyDistance) {
      return true;
    }

    const distance = Math.sqrt(distanceSquared);
    const forwardX = Math.sin(this.cameraYaw);
    const forwardZ = Math.cos(this.cameraYaw);
    return ((dx * forwardX) + (dz * forwardZ)) / Math.max(distance, 0.001) >= -0.28;
  }

  private getIndicatorDistance(): number {
    if (this.graphicsQuality === 'low') {
      return 35;
    }
    if (this.graphicsQuality === 'medium') {
      return 46;
    }
    return 96;
  }

  private getHeldItemVisualDistance(): number {
    if (this.graphicsQuality === 'low') {
      return 38;
    }
    if (this.graphicsQuality === 'medium') {
      return 56;
    }
    return 999;
  }

  private getShadowDistance(): number {
    if (this.graphicsQuality === 'low') {
      return 45;
    }
    if (this.graphicsQuality === 'medium') {
      return 64;
    }
    return 999;
  }

  private shouldUsePreciseBotSight(actor: Actor, target: Actor): boolean {
    const preciseDistance = getPreciseBotSightDistance(this.graphicsQuality);
    return horizontalDistance(actor.position, this.player.position) < preciseDistance ||
      horizontalDistance(target.position, this.player.position) < preciseDistance;
  }

  private shouldUseBotPathfinding(actor: Actor, directDistance: number): boolean {
    if (directDistance <= 18) {
      return false;
    }

    if (this.graphicsQuality === 'high') {
      return this.isHighPriorityBot(actor) || directDistance < BOT_MID_PRIORITY_DISTANCE;
    }

    if (this.graphicsQuality === 'medium') {
      return this.isHighPriorityBot(actor) || horizontalDistance(actor.position, this.player.position) < BOT_NEAR_PRIORITY_DISTANCE;
    }

    return this.isHighPriorityBot(actor) && horizontalDistance(actor.position, this.player.position) < BOT_NEAR_PRIORITY_DISTANCE;
  }

  private shouldAllowBotBuilding(actor: Actor): boolean {
    if (this.graphicsQuality === 'high') {
      return this.isHighPriorityBot(actor) || horizontalDistance(actor.position, this.player.position) < BOT_MID_PRIORITY_DISTANCE;
    }

    if (this.graphicsQuality === 'medium') {
      return this.isHighPriorityBot(actor);
    }

    return false;
  }

  private shouldUseDetailedActorVisualUpdate(actor: Actor, actorIndex: number): boolean {
    if (actor === this.player) {
      return true;
    }

    const distanceToPlayer = horizontalDistance(actor.position, this.player.position);
    if (distanceToPlayer <= this.getDetailedActorVisualDistance()) {
      return true;
    }

    if (this.graphicsQuality === 'medium') {
      return (this.simulationTick + actorIndex) % 2 === 0;
    }

    return this.graphicsQuality !== 'low' || (this.simulationTick + actorIndex) % 3 === 0;
  }

  private syncActorTransformOnly(actor: Actor): void {
    actor.group.position.copy(actor.position);
    actor.group.rotation.y = actor.yaw;
    actor.parachuteGroup.visible = actor.spawnState === 'parachuting';
    actor.lastPosition.copy(actor.position);
    const detailed = actor === this.player ||
      horizontalDistance(actor.position, this.player.position) <= this.getDetailedActorVisualDistance();
    for (const part of actor.detailParts) {
      part.visible = detailed;
    }
    if (!detailed) {
      actor.heldItemRoot.visible = false;
    }
    if (actor !== this.player) {
      actor.healthBarRoot.visible = false;
      actor.ringMesh.visible = false;
    }
    actor.shadowMesh.visible = actor.spawnState === 'parachuting';
    const shadowMaterial = actor.shadowMesh.material as THREE.MeshBasicMaterial;
    shadowMaterial.opacity = actor.spawnState === 'parachuting' ? 0.08 : 0;
  }

  private getAdjustedCount(base: number, minimum: number): number {
    const multiplier = this.graphicsQuality === 'low' ? 0.18 : this.graphicsQuality === 'medium' ? 0.28 : 0.42;
    return Math.max(minimum, Math.round(base * multiplier));
  }

  private getAdjustedCoverCount(base: number, minimum: number): number {
    const coverMultiplier = this.graphicsQuality === 'low' ? COVER_DENSITY_MULTIPLIER * 0.46 : this.graphicsQuality === 'medium' ? COVER_DENSITY_MULTIPLIER * 0.6 : COVER_DENSITY_MULTIPLIER * 0.78;
    return Math.max(minimum, Math.round(this.getAdjustedCount(base, minimum) * coverMultiplier));
  }

  private getScaledCoverLoopCount(base: number): number {
    const coverMultiplier = this.graphicsQuality === 'low' ? COVER_DENSITY_MULTIPLIER * 0.46 : this.graphicsQuality === 'medium' ? COVER_DENSITY_MULTIPLIER * 0.6 : COVER_DENSITY_MULTIPLIER * 0.78;
    return Math.max(1, Math.round(base * coverMultiplier));
  }

  private getAdjustedDistrictDensity(base: number): number {
    if (this.graphicsQuality === 'low') {
      return Math.max(1, base - 5);
    }
    if (this.graphicsQuality === 'medium') {
      return Math.max(1, base - 4);
    }
    return Math.max(2, base - 2);
  }

  private getAdjustedFloorCount(base: number): number {
    if (this.graphicsQuality === 'low') {
      return Math.max(1, base - 5);
    }
    if (this.graphicsQuality === 'medium') {
      return Math.max(1, base - 4);
    }
    return Math.max(2, base - 2);
  }

  private getBotDecisionInterval(): number {
    if (this.graphicsQuality === 'low') {
      return this.rng.range(1.7, 2.45);
    }
    if (this.graphicsQuality === 'medium') {
      return this.rng.range(1.2, 1.8);
    }
    return this.rng.range(0.82, 1.2);
  }

  private getBotRepathInterval(): number {
    if (this.graphicsQuality === 'low') {
      return this.rng.range(3.1, 4.6);
    }
    if (this.graphicsQuality === 'medium') {
      return this.rng.range(2.4, 3.5);
    }
    return this.rng.range(1.5, 2.2);
  }

  private getBotSenseInterval(engaged: boolean): number {
    if (this.graphicsQuality === 'low') {
      return engaged ? this.rng.range(0.5, 0.72) : this.rng.range(0.66, 0.94);
    }
    if (this.graphicsQuality === 'medium') {
      return engaged ? this.rng.range(0.34, 0.5) : this.rng.range(0.48, 0.68);
    }
    return engaged ? this.rng.range(0.2, 0.3) : this.rng.range(0.3, 0.42);
  }

  private getHudUpdateIntervalMs(): number {
    return getHudUpdateIntervalMs(this.graphicsQuality);
  }
}
