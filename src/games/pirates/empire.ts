import {
  playerStart,
  startBoat,
  ships,
  roadCars,
  inHouse,
  inside,
  manor,
  distance,
  locations,
  clamp,
  airfield,
  outfits,
} from "./world";
import type { Pose, Point } from "./world";

export const skills = [
  ["Stamina", "Sprint and swim longer"],
  ["Strength", "Carry one more crate"],
  ["Marksmanship", "Steadier aim and higher damage"],
  ["Sailing", "Faster turns and acceleration"],
  ["Engineering", "Repair hulls and cars faster"],
  ["Trading", "Better prices at every stall"],
  ["Leadership", "Quicker backup and stronger crews"],
  ["Health", "15 more maximum HP"],
] as const;
export const graphics = ["Auto", "Low", "Medium", "High", "Ultra"] as const;
export type Quality = (typeof graphics)[number];
export const cargo = ["Electronics", "Spices", "Silk"] as const;
const prices = [
  [800, 570, 640],
  [1200, 700, 780],
  [900, 980, 1100],
  [1450, 1220, 1300],
];
export const names = ["Cabdi", "Asha", "Liibaan", "Sagal", "Idris", "Fadumo", "Yuusuf", "Nimco"];
export const contracts = [
  { name: "Harbor run", seconds: 60, pay: 320 },
  { name: "Island supplies", seconds: 240, pay: 1080 },
  { name: "Deep sea salvage", seconds: 900, pay: 3200 },
  { name: "Ocean crossing", seconds: 3600, pay: 10000 },
] as const;
export const assignments = [
  {
    name: "First voyage",
    desc: "Bring a crate back from any ship and sell it in town.",
    target: 1,
    pay: 500,
  },
  { name: "Pilot’s log", desc: "Walk ashore at Beacon Cay beside the lighthouse.", target: 1, pay: 700 },
  { name: "Clear the strait", desc: "Defeat five rival fighters.", target: 5, pay: 1200 },
  { name: "Market rush", desc: "Deliver three crates to merchants.", target: 3, pay: 1450 },
  { name: "Duel at sea", desc: "Clear the deck of a rival boss ship.", target: 1, pay: 2500 },
] as const;
export type Mission = { id: number; job: number; ends: number; pay: number };
export type Captain = { name: string; mission: Mission | null; supportUntil: number; arrives: number };
export type Enemy = Pose & {
  hp: number;
  kind: "rival" | "police";
  home: Point;
  reload: number;
  recover: number;
  wake: number;
};
export type Vessel = Pose & {
  hp: number;
  guards: number;
  guardMask?: number;
  loot: number;
  reload: number;
  respawn: number;
  phase: number;
};
export type Car = Pose & { hp: number; speed: number };
export type Boat = Car & { pilot: boolean; rescue: boolean; cargo: number[] };
export type Player = Pose & {
  hp: number;
  stamina: number;
  y: number;
  deck: number;
  mode: "foot" | "helm" | "car" | "swim" | "air";
  car: number;
  cargo: number[];
  loose: number;
};
export type Boarding = {
  from: Point;
  y: number;
  elapsed: number;
  id: number;
  offset: Point;
  steer?: boolean;
};
// Optional so v1 captains from before the playtest fixes still load.
export type Passage = {
  heading: number;
  pitch: number;
  freeLook: number;
  chosen: number;
  target: Point | null;
  jumpSpeed: number;
  drift: Point;
  jumpLock: number;
  climb: Boarding | null;
  lastHit: number;
  lastShot: number;
};
export type Empire = {
  passage?: Passage;
  version: 1;
  id: string;
  name: string;
  outfit: number;
  bank: number;
  locker: number[];
  xp: number;
  ranks: number[];
  rifle: boolean;
  team: number;
  fleet: Captain[];
  hull: number;
  manor: boolean;
  island: boolean;
  chopper: boolean;
  player: Player;
  boat: Boat;
  cars: Car[];
  air: Pose;
  ships: Vessel[];
  enemies: Enemy[];
  stars: number;
  missions: number;
  job: number;
  count: number;
  discoveries: string[];
  bosses: string[];
  serial: number;
  notice: string;
  sailed: boolean;
  time: number;
  saved: number;
};
export const level = (s: Empire) => 1 + Math.floor(s.xp / 100);
export const points = (s: Empire) => level(s) - 1 - s.ranks.reduce((sum, v) => sum + v, 0);
export const maxHP = (s: Empire) => 100 + s.ranks[7] * 15;
export const maxHull = (s: Empire) => 180 + s.hull * 90;
export const worth = (s: Empire, items: number[], shop: number) =>
  items.reduce((sum, item) => sum + Math.round(prices[shop - 1][item] * (1 + s.ranks[5] * 0.08)), 0);
export const boatCapacity = (s: Empire) => 4 + 2 * s.hull;
export const carry = (s: Empire) => 1 + s.ranks[1];
export const earned = (n: number) => n.toLocaleString("en-US");
export const xp = (s: Empire, n: number) => {
  s.xp = Math.min(8000, s.xp + n);
};
export const report = (s: Empire, msg: string) => {
  s.notice = msg;
};
export const newBoat = (): Boat => ({
  ...startBoat,
  speed: 0,
  hp: 180,
  pilot: false,
  rescue: false,
  cargo: [],
});
export const newPlayer = (): Player => ({
  ...playerStart,
  y: 1,
  hp: 100,
  stamina: 100,
  deck: -2,
  car: -1,
  mode: "foot",
  loose: 0,
  cargo: [],
});
export const enemy = (x: number, z: number, kind: Enemy["kind"]): Enemy => ({
  x,
  z,
  hp: 60,
  yaw: 0,
  kind,
  home: { x, z },
  reload: 1.7,
  recover: 0,
  wake: 0,
});
export const vessel = (i: number): Vessel => {
  const v = ships[i];
  return {
    x: v.x,
    z: v.z,
    yaw: Math.PI * 0.5,
    hp: v.hp,
    guards: v.guards,
    loot: v.loot,
    reload: 2,
    respawn: 0,
    phase: 0,
  };
};
export function start(name: string, outfit = 0): Empire {
  return {
    version: 1,
    id: crypto.randomUUID(),
    name: name.trim().slice(0, 22) || "Cabdi",
    outfit,
    bank: 500,
    locker: [],
    xp: 0,
    ranks: skills.map(() => 0),
    rifle: false,
    team: 0,
    fleet: [],
    hull: 0,
    manor: false,
    island: false,
    chopper: false,
    player: newPlayer(),
    boat: newBoat(),
    cars: roadCars.map(([x, z], i) => ({ x, z, yaw: (i % 2) * Math.PI, speed: 0, hp: 110 })),
    air: { ...airfield, yaw: Math.PI / 2 },
    ships: ships.map((_, i) => vessel(i)),
    enemies: [
      enemy(-18, -56, "rival"),
      enemy(-44, 33, "rival"),
      enemy(-73, -37, "rival"),
      enemy(-18, 44, "rival"),
      enemy(-85, 13, "rival"),
      enemy(-18, -26, "police"),
      enemy(-45, 8, "police"),
      enemy(-65, -54, "police"),
    ],
    stars: 0,
    missions: 0,
    job: 0,
    count: 0,
    discoveries: [],
    bosses: [],
    serial: 0,
    notice: "",
    sailed: false,
    time: 0,
    saved: 0,
  };
}
export function advance(s: Empire, job: number) {
  if (s.job !== job) return;
  const task = assignments[job];
  if (++s.count < task.target) return;
  s.bank += task.pay;
  xp(s, 80);
  s.missions++;
  s.count = 0;
  s.job = job === assignments.length - 1 ? 1 : job + 1;
  report(s, task.name + " complete · +" + earned(task.pay) + " coins · +80 XP");
}
export function settle(s: Empire, now: number) {
  let total = 0;
  for (const c of s.fleet) {
    const m = c.mission;
    if (!m || now < m.ends) continue;
    c.mission = null;
    total += m.pay;
    xp(s, 25);
  }
  if (total) {
    s.bank += total;
    report(s, "Fleet returned · +" + earned(total) + " coins");
  }
  return total;
}
export function dispatch(s: Empire, i: number, job: number, now: number) {
  const c = s.fleet[i],
    task = contracts[job];
  if (!c || !task || c.mission || c.supportUntil > now) return false;
  c.mission = { id: ++s.serial, job, pay: task.pay, ends: now + task.seconds * 1000 };
  report(s, c.name + " departed · " + task.name);
  return true;
}
// Resolve the mission before confirming recall. A stale confirmation must
// never abandon the next job, or claw back an already-earned payout.
export function recall(s: Empire, i: number, id: number, now: number) {
  settle(s, now);
  const c = s.fleet[i];
  if (!c || c.supportUntil > now || (c.mission?.id ?? 0) !== id) return false;
  c.mission = null;
  c.arrives = now + Math.max(1000, 6000 - s.ranks[6] * 500);
  c.supportUntil = c.arrives + 60000;
  report(s, c.name + " is coming to help");
  return true;
}
export function rankUp(s: Empire, i: number) {
  if (!skills[i] || s.ranks[i] >= 10 || points(s) < 1) return false;
  s.ranks[i]++;
  if (i === 7) s.player.hp += 15;
  report(s, skills[i][0] + " · rank " + s.ranks[i]);
  return true;
}
export function offers(s: Empire) {
  return {
    hire: {
      label: "Hire a deckhand",
      cost: 200 + s.team * 250,
      done: s.team >= 4,
      desc: "Pilots your boat, rescues swimmers and defends the deck.",
    },
    rifle: {
      label: "Service rifle",
      cost: 650,
      done: s.rifle,
      desc: "Faster shots, more damage and longer reach.",
    },
    hull: {
      label: "Refit speedboat",
      cost: 750 * (s.hull + 1),
      done: s.hull >= 4,
      desc: "More speed, 90 hull points and two cargo slots.",
    },
    fleet: {
      label: "Hire " + (names[s.fleet.length] ?? "a captain") + " & launch a boat",
      cost: 1100 + 500 * s.fleet.length,
      done: s.fleet.length >= names.length,
      desc: "Assign paid runs or call for armed backup.",
    },
    manor: {
      label: "Hilltop mansion",
      cost: 6500,
      done: s.manor,
      desc: "Own the hilltop residence and use its vault.",
    },
    chopper: {
      label: "Helicopter",
      cost: 9500,
      done: s.chopper,
      desc: "Fly from the helipad. Land in clear space.",
    },
    island: {
      label: "Pearl Island",
      cost: 15500,
      done: s.island,
      desc: "Claim Pearl Island and open your island trading post.",
    },
  };
}
export type Purchase = keyof ReturnType<typeof offers>;
export function buy(s: Empire, item: Purchase) {
  const deal = offers(s)[item];
  if (!deal || deal.done || s.bank < deal.cost) return false;
  s.bank -= deal.cost;
  switch (item) {
    case "hire":
      s.team++;
      break;
    case "fleet":
      s.fleet.push({ name: names[s.fleet.length], mission: null, supportUntil: 0, arrives: 0 });
      break;
    case "hull":
      s.hull++;
      s.boat.hp = maxHull(s);
      break;
    default:
      s[item] = true;
  }
  report(s, deal.label + " · purchased");
  return true;
}
export function sell(s: Empire, shop: number) {
  const p = s.player;
  if (
    !p.cargo.length ||
    shop < 1 ||
    shop > 4 ||
    (shop === 4 && !s.island) ||
    distance(p, locations[shop === 4 ? 9 : shop]) > 3.6 ||
    p.mode !== "foot"
  )
    return false;
  const total = worth(s, p.cargo, shop),
    amount = p.cargo.length;
  s.bank += total;
  p.cargo = [];
  xp(s, amount * 45);
  report(s, "Sold · +" + earned(total) + " coins");
  const job = s.job;
  if (job === 0 || job === 3) for (let i = 0; i < amount; i++) advance(s, job);
  return true;
}
export function vault(s: Empire, op: "deposit" | "store" | "withdraw") {
  const p = s.player;
  if (!inHouse(p) && !(s.manor && inside(p, manor, -0.2))) return false;
  if (op === "deposit" && p.loose > 0) {
    s.bank += p.loose;
    p.loose = 0;
  } else if (op === "store" && p.cargo.length) {
    s.locker.push(...p.cargo);
    p.cargo = [];
  } else if (op === "withdraw" && s.locker.length && p.cargo.length < carry(s))
    p.cargo.push(s.locker.shift()!);
  else return false;
  return true;
}
export const outfitName = (s: Empire) => outfits[clamp(s.outfit, 0, outfits.length - 1)].name;
