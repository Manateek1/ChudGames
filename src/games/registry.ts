import { lazy } from "react";
import { apexCourses } from "./apex/courses";
import type { GameDefinition, ThumbnailRenderer } from "../types/arcade";
import { AsteroidsPulse } from "./asteroidsPulse";
import { ApexRun } from "./apexRun";
import { BrickBreakerBlitz } from "./brickBreakerBlitz";
import { BuildBlox } from "./buildBlox";
import { FortLite } from "./fortlite";
import { Game2048 } from "./game2048";
import { MemoryMatch } from "./memoryMatch";
import { NeonDodger } from "./neonDodger";
import { PongNeon } from "./pongNeon";
import { PrecisionRunner } from "./precisionRunner";
import { RhythmTap } from "./rhythmTap";
import { VoidSurvival } from "./voidSurvival";

const simpleBackground = (ctx: CanvasRenderingContext2D, width: number, height: number): void => {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#090f27");
  gradient.addColorStop(1, "#111f4f");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
};

const createThumbnail = (draw: ThumbnailRenderer): ThumbnailRenderer =>
  (ctx, elapsed, width, height) => {
    simpleBackground(ctx, width, height);
    draw(ctx, elapsed, width, height);
  };

const neonThumb = createThumbnail((ctx, elapsed, width, height) => {
  const t = elapsed * 0.002;
  ctx.strokeStyle = "rgba(78,255,238,0.24)";
  for (let x = -24; x < width + 24; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x + (t % 24), 0);
    ctx.lineTo(x + (t % 24), height);
    ctx.stroke();
  }

  ctx.fillStyle = "#ff6b84";
  ctx.fillRect(width * 0.25, height * 0.2 + Math.sin(t) * 8, 56, 56);
  ctx.fillStyle = "#50fff0";
  ctx.beginPath();
  ctx.arc(width * 0.68, height * 0.72, 16, 0, Math.PI * 2);
  ctx.fill();
});

const asteroidThumb = createThumbnail((ctx, elapsed, width, height) => {
  const t = elapsed * 0.003;
  ctx.strokeStyle = "#ff7a9f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width * 0.28, height * 0.25);
  ctx.lineTo(width * 0.18, height * 0.55);
  ctx.lineTo(width * 0.3, height * 0.48);
  ctx.lineTo(width * 0.4, height * 0.55);
  ctx.closePath();
  ctx.stroke();

  ctx.strokeStyle = "#4affef";
  ctx.beginPath();
  ctx.arc(width * 0.72, height * 0.5, 30 + Math.sin(t) * 4, 0, Math.PI * 2);
  ctx.stroke();
});

const brickThumb = createThumbnail((ctx, elapsed, width, height) => {
  const t = elapsed * 0.002;
  ctx.fillStyle = "#4efff0";
  ctx.fillRect(width * 0.4 + Math.sin(t) * 20, height * 0.78, 92, 12);
  ctx.fillStyle = "#ffe16b";
  ctx.beginPath();
  ctx.arc(width * 0.5, height * 0.66, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff6785";
  for (let i = 0; i < 4; i += 1) {
    ctx.fillRect(width * 0.2 + i * 42, height * 0.28, 32, 14);
  }
});

const survivalThumb = createThumbnail((ctx, elapsed, width, height) => {
  const t = elapsed * 0.003;
  ctx.fillStyle = "#54fff2";
  ctx.beginPath();
  ctx.arc(width * 0.5, height * 0.5, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff6b83";
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI * 2 * i) / 6 + t;
    ctx.beginPath();
    ctx.arc(width * 0.5 + Math.cos(angle) * 60, height * 0.5 + Math.sin(angle) * 40, 10, 0, Math.PI * 2);
    ctx.fill();
  }
});

const rhythmThumb = createThumbnail((ctx, elapsed, width, height) => {
  const t = elapsed * 0.001;
  const lane = width / 4;
  for (let i = 0; i < 4; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? "#101a3f" : "#0d1434";
    ctx.fillRect(i * lane, 0, lane, height);
  }
  ctx.fillStyle = "#4efff0";
  ctx.fillRect(0, height - 34, width, 4);
  for (let i = 0; i < 4; i += 1) {
    ctx.fillStyle = "#ff8d61";
    const y = (height - 40) - ((t * 180 + i * 40) % (height - 60));
    ctx.fillRect(i * lane + 10, y, lane - 20, 12);
  }
});

const runnerThumb = createThumbnail((ctx, elapsed, width, height) => {
  const t = elapsed * 0.005;
  ctx.fillStyle = "#14203f";
  ctx.fillRect(0, height * 0.75, width, height * 0.25);
  ctx.fillStyle = "#4dfff1";
  ctx.fillRect(width * 0.18, height * 0.58 - Math.abs(Math.sin(t)) * 22, 18, 34);
  ctx.fillStyle = "#ff6e89";
  ctx.fillRect(width * 0.7, height * 0.62, 24, 30);
});

const gridThumb = createThumbnail((ctx, elapsed, width, height) => {
  const t = elapsed * 0.002;
  const size = 4;
  const pad = 16;
  const cell = (height - pad * 2) / size;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      ctx.fillStyle = "#1a2756";
      ctx.fillRect(pad + x * cell, pad + y * cell, cell - 4, cell - 4);
    }
  }
  ctx.fillStyle = "#ffbc5e";
  ctx.fillRect(pad + ((Math.floor(t) % 4) * cell), pad + cell, cell - 4, cell - 4);
  ctx.fillStyle = "#4dfff1";
  ctx.fillRect(pad + cell * 2, pad + cell * 2, cell - 4, cell - 4);
});

const memoryThumb = createThumbnail((ctx, elapsed, width, height) => {
  const t = Math.floor(elapsed * 0.003);
  const cols = 4;
  const rows = 3;
  const gap = 8;
  const cardW = (width - gap * (cols + 1)) / cols;
  const cardH = (height - gap * (rows + 1)) / rows;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const index = y * cols + x;
      const faceUp = index % 5 === t % 5;
      ctx.fillStyle = faceUp ? "#55fff1" : "#1a2756";
      ctx.fillRect(gap + x * (cardW + gap), gap + y * (cardH + gap), cardW, cardH);
    }
  }
});

const pongThumb = createThumbnail((ctx, elapsed, width, height) => {
  const t = elapsed * 0.002;
  ctx.fillStyle = "#4efff0";
  ctx.fillRect(20, height * 0.35 + Math.sin(t) * 22, 10, 56);
  ctx.fillStyle = "#ffb866";
  ctx.fillRect(width - 30, height * 0.45 + Math.cos(t * 1.2) * 22, 10, 56);
  ctx.fillStyle = "#f4fbff";
  ctx.beginPath();
  ctx.arc(width * 0.5 + Math.sin(t * 2) * 70, height * 0.52, 7, 0, Math.PI * 2);
  ctx.fill();
});

export const gameRegistry: GameDefinition[] = [
  {
    id: "buildblox",
    islandGateDegrees: 270,
    title: "BuildBlox",
    genre: "action",
    shortDescription: "Build a tide mill, explore caves and grow a workshop from bare stone.",
    description: "Explore a seeded voxel region, gather slate and reeds, and build water-powered workshops. Choose Survival for the crafting trail or Building for flight and the full material catalog.",
    controls: [
      "WASD moves, Space jumps, Shift sprints, and Ctrl crouches.",
      "Look with the mouse. Hold left click to mine and right click to place or use your held item.",
      "E interacts, Tab opens the pack, and Q recalls the last belt slot.",
      "Select slots with 1–7 or the wheel. Hold Alt for the build palette.",
    ],
    tutorial: [
      "Choose New world or reopen a saved region. A blank seed generates a new 64-bit seed.",
      "Collect loose slate and fiber at camp. Open Quick Assembly in the pack to make cord and a stone hammer.",
      "Building mode gives you flight and unlimited materials. Drive through the BuildBlox gate to return here from the island.",
    ],
    tags: ["sandbox", "building", "survival", "voxel"],
    difficulties: ["normal"],
    modes: [
      { id: "survival", label: "Survival", description: "Gather supplies, craft tools and keep warm." },
      { id: "building", label: "Building", description: "Fly, paint and construct with the material catalog." },
    ],
    defaultMode: "survival",
    usesCanvas: false,
    isNew: true,
    thumbnail: "/island/buildblox-cover.webp",
    component: BuildBlox,
  },
  {
    id: "apex-run",
    islandGateDegrees: 0,
    title: "Apex Run", genre: "action",
    shortDescription: "Three circuits. One car. Chase your best lap.",
    description: "Choose a track car and race through alpine hills, snowy switchbacks, and oceanfront bends. Chase your best lap and race your saved ghost.",
    controls: ["Accelerate: W / Up", "Brake / Reverse: S / Down", "Steer: A / D or Left / Right", "Handbrake: Space", "Camera: C · Recover: R (+3 sec) · Restart: Tap R twice", "Course menu: Esc · Pause / Resume: P", "Gamepad: left stick, RT / LT, A handbrake"],
    tutorial: ["Brake before corners, steer toward the apex, then ease onto the throttle.", "Pass eight sectors in order to set a lap. Your best run becomes a ghost.", "Press R to recover to the last sector with a three-second penalty. Tap R twice quickly to restart the lap."],
    tags: ["time-attack", "racing", "cars", "3d", "ghost"], difficulties: ["normal"], usesCanvas: true, isNew: true, thumbnail: apexCourses[0].image, modes: [...apexCourses], defaultMode: apexCourses[0].id, component: ApexRun,
  },
  {
    id: "neon-dodger",
    islandGateDegrees: 30,
    title: "Neon Dodger",
    genre: "action",
    shortDescription: "Dodge accelerating obstacles in a neon storm.",
    description: "High-speed survival with pickups, escalating tempo, and precise movement.",
    controls: ["Move: Arrow Keys / WASD", "Pause: Esc / P", "Mobile: virtual d-pad"],
    tutorial: [
      "Stay alive as long as possible while obstacle speed ramps every few seconds.",
      "Collect yellow cores for score spikes and particle bursts.",
      "Near misses are tempting, but collisions end the run instantly.",
    ],
    tags: ["survival", "neon", "dodge"],
    difficulties: ["easy", "normal", "hard"],
    usesCanvas: true,
    isNew: true,
    thumbnail: neonThumb,
    component: NeonDodger,
  },
  {
    id: "asteroids-pulse",
    islandGateDegrees: 60,
    title: "Asteroids Pulse",
    genre: "action",
    shortDescription: "Vector ship combat with splits, wraps, and lives.",
    description: "Rotate, thrust, and blast asteroid clusters before they overwhelm your hull.",
    controls: ["Rotate: Left/Right", "Thrust: Up", "Shoot: Space/Enter", "Brake: Down"],
    tutorial: [
      "Destroy large asteroids to split them into faster fragments.",
      "Keep momentum; your ship drifts and wraps across screen edges.",
      "You only have a few lives, so avoid direct collisions.",
    ],
    tags: ["spaceship", "arcade", "shoot"],
    difficulties: ["easy", "normal", "hard"],
    usesCanvas: true,
    thumbnail: asteroidThumb,
    component: AsteroidsPulse,
  },
  {
    id: "brick-breaker-blitz",
    islandGateDegrees: 120,
    title: "Brick Breaker Blitz",
    genre: "action",
    shortDescription: "Multi-level brick breaker with powerups.",
    description: "Clear layered brick fields while collecting wide paddle, slow-ball, and multi-ball boosts.",
    controls: ["Move Paddle: Left/Right", "Pause: Esc / P", "Mobile: d-pad"],
    tutorial: [
      "Break all bricks to advance levels and claim bonus points.",
      "Catch falling powerups to alter paddle and ball behavior.",
      "Lose all reserve balls and the run ends.",
    ],
    tags: ["paddle", "powerups", "levels"],
    difficulties: ["easy", "normal", "hard"],
    usesCanvas: true,
    thumbnail: brickThumb,
    component: BrickBreakerBlitz,
  },
  {
    id: "fortlite",
    islandGateDegrees: 90,
    title: "FortLite",
    genre: "action",
    shortDescription: "Offline battle royale with bots, building, and third-person combat.",
    description: "Parachute onto the island, find weapons, and build cover to survive the storm. Play solo or in duos.",
    controls: [
      "Move: WASD",
      "Look / Aim: Mouse after clicking the arena",
      "Shoot / Harvest: Left Mouse",
      "Sprint: Left Shift, Jump: Space, Loot: Auto Pickup, Zoom: Hold Right Mouse or E",
      "Weapons: 1 Rifle, 2 Shotgun, 3 SMG",
      "Build: Q to enter/exit, Z wall, X floor, C ramp, R to rotate",
    ],
    tutorial: [
      "Click into the arena to capture the mouse, steer your drop, and fight in third-person until you aim with right click or E.",
      "Run through loot to collect weapons and ammo automatically, then harvest materials so you can build under pressure.",
      "Stay ahead of the storm and be the last player or last duo alive to win the match.",
    ],
    tags: ["battle-royale", "third-person", "building"],
    difficulties: ["normal"],
    modes: [
      {
        id: "solo",
        label: "Solo",
        description: "Classic every-player-for-themselves FortLite."
      },
      {
        id: "duos",
        label: "Duos",
        description: "25 teams of two with double floor-loot spawns."
      }
    ],
    defaultMode: "solo",
    isAvailable: true,
    usesCanvas: false,
    isNew: true,
    thumbnail: "/game-captures/fortlite.webp",
    component: FortLite,
  },
  {
    id: "void-survival",
    islandGateDegrees: 150,
    title: "Void Survival",
    genre: "action",
    shortDescription: "Top-down wave survival with auto-upgrades.",
    description: "Kite enemies, gather XP, and evolve your build in real time to survive longer waves.",
    controls: ["Move: Arrow Keys / WASD", "Auto-fire at nearest enemy", "Pause: Esc / P"],
    tutorial: [
      "Stay mobile while enemies scale in speed and health.",
      "Collect green orbs for XP and random upgrades.",
      "Your health drains on contact, so spacing is everything.",
    ],
    tags: ["waves", "survival", "upgrades"],
    difficulties: ["easy", "normal", "hard"],
    usesCanvas: true,
    thumbnail: survivalThumb,
    component: VoidSurvival,
  },
  {
    id: "rhythm-tap",
    islandGateDegrees: 180,
    title: "Rhythm Tap",
    genre: "reflex",
    shortDescription: "Hit notes on-time and build huge combos.",
    description: "A lane-based timing challenge with perfect/good windows and combo pressure.",
    controls: ["Keys: D F J K", "Tap lanes on mobile", "Pause: Esc"],
    tutorial: [
      "Tap notes when they reach the hit line.",
      "Perfect timing boosts score and combo growth.",
      "Missed notes reset combo and reduce accuracy.",
    ],
    tags: ["timing", "combo", "music"],
    difficulties: ["easy", "normal", "hard"],
    usesCanvas: true,
    thumbnail: rhythmThumb,
    component: RhythmTap,
  },
  {
    id: "precision-runner",
    islandGateDegrees: 210,
    title: "Precision Runner",
    genre: "reflex",
    shortDescription: "One-button jumps with streak pressure.",
    description: "Thread tight obstacle gaps, maintain streak chains, and chase higher speed tiers.",
    controls: ["Jump: Space / Up", "Pause: Esc", "Mobile: Action button"],
    tutorial: [
      "Your runner auto-sprints; only jump timing matters.",
      "Each obstacle cleared extends your streak multiplier.",
      "One collision ends the run, so read distance not panic.",
    ],
    tags: ["runner", "timing", "streak"],
    difficulties: ["easy", "normal", "hard"],
    usesCanvas: true,
    thumbnail: runnerThumb,
    component: PrecisionRunner,
  },
  {
    id: "game-2048",
    islandGateDegrees: 240,
    title: "Fusion 2048",
    genre: "puzzle",
    shortDescription: "Swipe and merge tiles into huge values.",
    description: "A polished 2048-style board with keyboard/swipe controls and progression targets.",
    controls: ["Move: Arrow Keys / WASD", "Swipe on mobile", "Pause: Esc"],
    tutorial: [
      "Slide all tiles in one direction each move.",
      "Equal tiles merge into bigger values when they collide.",
      "Keep open spaces or the board locks up quickly.",
    ],
    tags: ["merge", "strategy", "numbers"],
    difficulties: ["easy", "normal", "hard"],
    usesCanvas: false,
    thumbnail: gridThumb,
    component: Game2048,
  },
  {
    id: "memory-match",
    islandGateDegrees: 300,
    title: "Memory Match",
    genre: "puzzle",
    shortDescription: "Timed card matching with combo bonus.",
    description: "Flip, memorize, and chain matches quickly to maximize your end-run bonus.",
    controls: ["Tap cards to reveal", "Match all pairs before timer runs out", "Pause: Esc"],
    tutorial: [
      "Reveal two cards and remember symbol locations.",
      "Consecutive matches increase combo scoring.",
      "Beat the timer for a bonus and confetti finish.",
    ],
    tags: ["memory", "timer", "match"],
    difficulties: ["easy", "normal", "hard"],
    usesCanvas: false,
    thumbnail: memoryThumb,
    component: MemoryMatch,
  },
  {
    id: "pong-neon",
    islandGateDegrees: 330,
    title: "Pong Neon",
    genre: "action",
    shortDescription: "Classic pong with single-player and local versus.",
    description: "Play against adaptive AI or switch to local duel mode for two-player battles.",
    controls: [
      "Single: W/S or Up/Down (left paddle)",
      "Duel: P1 W/S, P2 ArrowUp/ArrowDown",
      "Mobile Duel: P1 Up/Down + P2 Up/Down buttons",
    ],
    tutorial: [
      "In single-player mode, the right paddle is AI-controlled.",
      "In duel mode, both paddles are player-controlled on the same device.",
      "First to 7 points wins the match.",
    ],
    tags: ["pong", "duel", "classic"],
    difficulties: ["easy", "normal", "hard"],
    modes: [
      {
        id: "single",
        label: "Single Player",
        description: "Play against AI.",
      },
      {
        id: "duel",
        label: "Two Player",
        description: "Local versus on one screen.",
      },
    ],
    defaultMode: "single",
    usesCanvas: true,
    isNew: true,
    thumbnail: pongThumb,
    component: PongNeon,
  },
  {
    id: "mulberry-pond",
    title: "Mulberry Pond",
    islandGateDegrees: 15,
    genre: "tycoon",
    shortDescription: "Raise carp, cast from the jetty and trade with the village.",
    description: "Run a hillside carp farm from above. Raise four carp species, land a record catch, and earn a lantern walk and floating tea boat for the village.",
    controls: ["Click a fish or building to inspect and upgrade. Tap open water to feed", "Drag to rotate. Scroll or pinch to zoom", "Cast a line, then reel in the green band", "Esc or P to pause"],
    tutorial: [
      "Open Pond school for six hands-on lessons with your own fish. Mix the water, feed your carp and ship a crate.",
      "Keep oxygen in the green range for full fish income. Select the oxygen gauge to check your pond or mix the surface.",
      "Connect eight stations, dredge silt for silkworms, then enter the harvest fair to start a more profitable season.",
    ],
    tags: ["3D", "idle", "tycoon", "fish", "farm", "pond", "carp"],
    difficulties: ["normal"],
    usesCanvas: false,
    isNew: true,
    thumbnail: "/pond/mulberry-pond.webp",
    component: lazy(() => import("./pond/MulberryPond")),
  },
  {
    id: "pirates",
    title: "Pirates of the Arabian Sea",
    islandGateDegrees: 75,
    genre: "action",
    shortDescription: "Take the wheel in Mogadishu and build a pirate fleet.",
    description: "Explore Mogadishu on foot or by speedboat. Board rival ships, carry cargo to market and hire captains to command your fleet in a continuous solo adventure.",
    controls: ["WASD to move or drive, Shift to sprint, Space to jump", "Mouse to look, hold right click to aim on land or in water, left click or F to fire, R to repair", "E to interact, Q for a second action, M for the chart, Tab for your captain", "Esc to pause or return to the launcher"],
    tutorial: [
      "Take the wheel at the main pier and follow the gold marker to a freighter.",
      "Clear the deck, board the ship and bring a crate to Ayaan at the harbor.",
      "Store loose coins at your safehouse. Visit the boatyard to hire your first crew.",
    ],
    tags: ["3D", "open world", "action", "pirates", "boats", "Mogadishu", "solo"],
    difficulties: ["normal"],
    usesCanvas: false,
    isNew: true,
    thumbnail: "/pirates/art.webp",
    component: lazy(() => import("./pirates/Pirates")),
  },
];

export const gameMap = new Map(gameRegistry.map((game) => [game.id, game]));
