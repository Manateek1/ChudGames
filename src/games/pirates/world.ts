// X is east, -Z is north. Local deck coordinates rotate with their parent vessel.
export type Point = { x: number; z: number };
export type Pose = Point & { yaw: number };
export type Box = Point & { w: number; d: number };
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const bearing = (a: Point, b: Point) => Math.atan2(b.x - a.x, a.z - b.z);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const along = (p: Point, angle: number, amount: number): Point => ({
  x: p.x + Math.sin(angle) * amount,
  z: p.z - Math.cos(angle) * amount,
});
export const world = (p: Pose, x: number, z: number): Point => ({
  x: p.x + x * Math.cos(p.yaw) - z * Math.sin(p.yaw),
  z: p.z + x * Math.sin(p.yaw) + z * Math.cos(p.yaw),
});
export function local(p: Pose, q: Point) {
  const x = q.x - p.x,
    z = q.z - p.z;
  return { x: x * Math.cos(p.yaw) + z * Math.sin(p.yaw), z: z * Math.cos(p.yaw) - x * Math.sin(p.yaw) };
}
export const inside = (p: Point, b: Box, r = 0) =>
  Math.abs(p.x - b.x) <= b.w / 2 + r && Math.abs(p.z - b.z) <= b.d / 2 + r;
export const coast = -9;
export const docks: Box[] = [0, -68, 68].map((z) => ({ x: -4, z, w: 10, d: 5 }));
export const house: Box = { x: -33, z: 0, w: 12, d: 10 };
export const manor: Box = { x: -99, z: -72, w: 16, d: 15 };
export const islands = [
  { x: 107, z: -118, r: 22, name: "Beacon Cay" },
  { x: 176, z: 57, r: 29, name: "Pearl Island" },
  { x: 45, z: 140, r: 17, name: "South Reef" },
];
export const airfield = { x: -48, z: 72 };
export const limits = { left: -139, right: 257, top: -205, bottom: 205 };
export const locations = [
  { x: -31, z: 0, name: "Safehouse", type: "home" },
  { x: -12, z: -12, name: "Ayaan · Harbor market", type: "market" },
  { x: -78, z: -29, name: "Farah · Old town", type: "market" },
  { x: -56, z: 23, name: "Sahra · Spice market", type: "market" },
  { x: -12, z: 13, name: "Boatyard", type: "fleet" },
  { x: -23, z: -28, name: "Outfitter", type: "shop" },
  { ...airfield, name: "Helipad", type: "pad" },
  { x: manor.x + 10, z: manor.z, name: "Hilltop mansion", type: "property" },
  ...islands.map((i) => ({ ...i, x: i.x - 8, type: "island" as const })),
] as const;
export const home = locations[0];
export const inHouse = (p: Point) => inside(p, house, -0.18);
export const onLand = (p: Point, r = 0) =>
  p.x <= coast + r || docks.some((b) => inside(p, b, r)) || islands.some((i) => distance(p, i) <= i.r + r);
export const inland = (p: Point) =>
  p.x >= limits.left && p.z >= limits.top && p.z <= limits.bottom && p.x <= limits.right;
export const blocks: (Box & { h: number })[] = [];
export const doors: Box[] = [house, manor];
for (const x of [-33, -55, -77, -99, -121]) {
  for (let j = -8; j <= 8; j++) {
    const z = j * 24;
    if (
      doors.some((b) => inside({ x, z }, b, 1)) ||
      (x === -55 && j === 3) ||
      (x === -55 && j === 1) ||
      (x === -77 && j === -1)
    )
      continue;
    blocks.push({ x, z, w: 14, d: 16, h: 6 + (Math.abs(j * 13 + x * 7) % 4) * 3.25 });
  }
}
export function walls(b: Box): Box[] {
  return [
    { x: b.x - b.w / 2, z: b.z, w: 0.3, d: b.d },
    ...[-1, 1].flatMap((sign) => [
      { x: b.x, z: b.z + (sign * b.d) / 2, w: b.w, d: 0.3 },
      { x: b.x + b.w / 2, z: b.z + (sign * (b.d + 3)) / 4, w: 0.3, d: (b.d - 3) / 2 },
    ]),
  ];
}
const obstacles = [
  ...blocks,
  ...doors.flatMap(walls),
  ...islands.map((i, n) => ({ x: i.x, z: i.z, w: n === 1 ? 11 : 5, d: n === 1 ? 12 : 5 })),
];
export function solid(p: Point, r = 0.34) {
  if (!inland(p)) return true;
  if (p.x > coast && p.x < 35) return false;
  return obstacles.some((b) => inside(p, b, r));
}
export function clearPath(a: Point, b: Point) {
  const steps = Math.ceil(distance(a, b) / 0.65);
  for (let i = 1; i < steps; i++)
    if (solid({ x: a.x + ((b.x - a.x) * i) / steps, z: a.z + ((b.z - a.z) * i) / steps }, 0.1)) return false;
  return true;
}
export function slide(p: Point, d: Point, valid: (q: Point) => boolean) {
  const x = p.x + d.x,
    z = p.z + d.z;
  if (valid({ x, z: p.z })) p.x = x;
  if (valid({ x: p.x, z })) p.z = z;
}
export const ships = [
  {
    name: "Bari Star",
    x: 20,
    z: -72,
    w: 10,
    d: 30,
    h: 2.05,
    speed: 1.2,
    guards: 2,
    hp: 105,
    loot: 3,
    type: "freighter",
  },
  {
    name: "The Opal",
    x: 84,
    z: 6,
    w: 7,
    d: 20,
    h: 1.42,
    speed: 2.1,
    guards: 2,
    hp: 130,
    loot: 4,
    type: "yacht",
  },
  {
    name: "Jade Runner",
    x: 28,
    z: 94,
    w: 9,
    d: 28,
    h: 2,
    speed: 1.4,
    guards: 3,
    hp: 165,
    loot: 5,
    type: "freighter",
  },
  {
    name: "Captain Warsame",
    x: 177,
    z: -77,
    w: 13,
    d: 34,
    h: 2.2,
    speed: 2.8,
    guards: 4,
    hp: 280,
    loot: 7,
    type: "boss",
  },
  {
    name: "Captain Hodan",
    x: 199,
    z: 145,
    w: 10,
    d: 28,
    h: 1.8,
    speed: 3.1,
    guards: 4,
    hp: 320,
    loot: 8,
    type: "boss",
  },
] as const;
export const startBoat = { x: 3.05, z: -3.6, yaw: 0 };
export const skiff = { w: 3.8, d: 8, h: 0.9 };
export const helm = { x: -0.65, z: -0.35 };
export const playerStart = { x: -0.55, z: 1.39, yaw: 0.17 };
const carColors = [0xece6d1, 0x2d546b, 0x913831, 0xa7875c];
export const carColor = (i: number) => carColors[i % carColors.length];
export const roadCars = [
  [-18, 5],
  [-18, -39],
  [-44, -12],
  [-66, 54],
  [-88, -65],
  [-18, 82],
  [-110, 16],
];
export const outfits = [
  { name: "Harbor", shirt: 0x155360, cloth: 0xb83a29, pants: 0xb0946b },
  { name: "Dhow", shirt: 0xe9dfc6, cloth: 0x197988, pants: 0x394c55 },
  { name: "Ember", shirt: 0x9e382c, cloth: 0x282d35, pants: 0x504c42 },
  { name: "Midnight", shirt: 0x202c41, cloth: 0xd6a450, pants: 0x2d3842 },
];
export const placesReached = [...locations.map((l) => l.name), "First landfall"];
// Local footprints of the bridge and containers in transport.freighter.
// All three checks (movement, guard fire and player fire) use the same cover.
const cover = ships.map(({ w, d, type }) => [
  { x: 0, z: d * 0.28, w: w * 0.72, d: d * 0.23 },
  ...(type === "yacht"
    ? []
    : [-1, 1].map((sign) => ({
        x: sign * w * 0.23,
        z: -d * 0.21,
        w: w * 0.26,
        d: d * 0.24,
      }))),
]);
export function deckBlocked(id: number, pos: Point) {
  return cover[id].some((box) => inside(pos, box, 0.16));
}
export function clearDeck(id: number, from: Point, to: Point) {
  const steps = Math.ceil(distance(from, to) / 0.25);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (
      cover[id].some((box) =>
        inside({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t }, box),
      )
    )
      return false;
  }
  return true;
}

export function pointOnDeck(p: Pose, q: Point, shape: { w: number; d: number }, margin = 0) {
  const t = local(p, q);
  return Math.abs(t.x) <= shape.w / 2 + margin && Math.abs(t.z) <= shape.d / 2 + margin;
}
export function deckDistance(p: Pose, q: Point, shape: { w: number; d: number }) {
  const t = local(p, q);
  return Math.hypot(Math.max(0, Math.abs(t.x) - shape.w / 2), Math.max(0, Math.abs(t.z) - shape.d / 2));
}
