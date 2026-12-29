import { Ray } from "three";
import { aimShot, livingGuards } from "./aim";
import { berth, navigate } from "./fleet";
import {
  names,
  advance,
  boatCapacity,
  carry,
  earned,
  level,
  maxHP,
  maxHull,
  newBoat,
  newPlayer,
  report,
  settle,
  vessel,
  xp,
} from "./empire";
import type { Empire, Enemy, Vessel } from "./empire";
import {
  along,
  bearing,
  clamp,
  clearPath,
  deckDistance,
  distance,
  docks,
  helm,
  home,
  house,
  inHouse,
  inland,
  inside,
  islands,
  local,
  locations,
  manor,
  onLand,
  pointOnDeck,
  ships,
  skiff,
  slide,
  solid,
  world,
  wrap,
} from "./world";
import type { Point, Pose } from "./world";

export type Panel =
  | "Guide"
  | "Chart"
  | "Captain"
  | "Abilities"
  | "Fleet"
  | "Hold"
  | "Jobs"
  | "Settings"
  | "Safe"
  | "Merchant"
  | "Outfitter"
  | "Boatyard"
  | "Estate"
  | "Pause";
export type Controls = {
  forward: number;
  side: number;
  run: boolean;
  fire: boolean;
  jump: boolean;
  look: number;
  repair: boolean;
};
export const neutral: Controls = {
  forward: 0,
  side: 0,
  run: false,
  fire: false,
  jump: false,
  look: 0,
  repair: false,
};
export type Sound = "shoot" | "impact" | "coin" | "boom" | "step" | "jump";
export type Event = {
  kind: Sound;
  from?: Point;
  to?: Point & { y?: number };
  weapon?: "pistol" | "rifle" | "crew";
};
export type Action = { name: string; run: () => void };
const pier = { x: 0, z: 0 };
const near = (p: Point, q: Point, n: number) => distance(p, q) < n;
const inVault = (s: Empire) =>
  s.player.mode === "foot" && (inHouse(s.player) || (s.manor && inside(s.player, manor, -0.2)));
const deckOf = (s: Empire, d: number) => (d === -1 ? s.boat : s.ships[d]);
const dimensions = (d: number) => (d === -1 ? skiff : ships[d]);
const sideOf = (a: Pose, b: Point, w: number, d: number) => {
  const t = local(a, b);
  return world(a, Math.sign(t.x || 1) * (w / 2 - 0.42), clamp(t.z, -d * 0.34, d * 0.34));
};

export const seaHeight = (x: number, z: number, t: number) =>
  Math.sin(x * 0.62 + z * 0.33 + t * 1.85) * 0.075 + Math.sin(z * 0.79 - x * 0.27 + t * 1.55) * 0.055;
export const deckHeight = (p: Point, deck: number, t: number) =>
  dimensions(deck).h + seaHeight(p.x, p.z, t) * 0.65;

export class Voyage {
  s: Empire;
  heading: number;
  pitch = 0.17;
  freeLook = 0;
  panel: Panel | null = null;
  shop = 1;
  chosen = -1;
  target: Point | null = null;
  // Negative deck ids distinguish shore/air (-2) and the player's boat (-1).
  lastShot = -100;
  lastStrike = -100;
  sight: (() => Ray) | null = null;
  lastHit = -100;
  lastStep = 0;
  lastRepair = -100;
  lastCrewShot = 0;
  lastPatrol = 0;
  jumpSpeed = 0;
  drift = { x: 0, z: 0 };
  jumpLock = 0;
  climb: { from: Point; y: number; elapsed: number; id: number; offset: Point; steer?: boolean } | null =
    null;
  messageUntil = 0;
  lastLevel: number;
  lastPay = 0;
  lastFoe: Point | null = null;
  dirty = false;
  events: Event[] = [];
  escorts = names.map((_, i) => berth(i));
  constructor(save: Empire) {
    this.s = save;
    this.heading = save.player.yaw;
    this.lastLevel = level(save);
    if (save.player.mode === "foot" && save.player.deck === -2 && save.player.y > 1.38)
      this.jumpSpeed = -0.01;
    if (save.notice) this.messageUntil = save.time + 4;
  }
  say(msg: string) {
    report(this.s, msg);
    this.messageUntil = this.s.time + 3.2;
  }
  change(action: () => void) {
    this.s.notice = "";
    action();
    this.messageUntil = this.s.time + 3.5;
    this.dirty = true;
    this.events.push({ kind: "coin" });
  }
  fallBack(sunk: boolean) {
    const s = this.s,
      p = s.player;
    if (sunk) {
      if (inVault(s) || p.mode === "car" || p.mode === "air" || (p.deck === -2 && onLand(p))) {
        s.boat = { ...newBoat(), hp: maxHull(s) };
        this.say("Boat lost · replacement at the pier. Cargo aboard lost.");
        this.dirty = true;
        return;
      }
    }
    const lost = p.loose,
      lostItems = p.cargo.length + s.boat.cargo.length;
    s.boat = { ...newBoat(), hp: maxHull(s) };
    s.player = { ...newPlayer(), x: home.x, z: home.z, yaw: Math.PI / 2, hp: maxHP(s) };
    s.cars.forEach((c) => (c.speed = 0));
    s.stars = 0;
    this.heading = s.player.yaw;
    this.jumpSpeed = 0;
    this.climb = null;
    this.panel = null;
    this.lastHit = -100;
    this.say(
      (sunk ? "Boat sunk" : "Defeated") +
        " · lost " +
        earned(lost) +
        " loose coins and " +
        lostItems +
        " crates. Boat at the pier.",
    );
    this.messageUntil = s.time + 6;
    this.dirty = true;
    this.events.push({ kind: "boom" });
  }
  look(dx: number, dy: number) {
    this.heading = wrap(this.heading + dx);
    this.pitch = clamp(this.pitch + dy, -0.35, 1.03);
    this.freeLook = 1.4;
  }
  setDeck(id: number, point: Point) {
    const s = this.s,
      p = s.player;
    p.mode = "foot";
    p.deck = id;
    p.x = point.x;
    p.z = point.z;
    p.y = id === -2 ? 1 : deckHeight(deckOf(s, id), id, s.time);
    this.jumpSpeed = 0;
    this.jumpLock = 0;
    this.climb = null;
    this.drift = { x: 0, z: 0 };
    s.boat.rescue = false;
  }
  board(id: number) {
    const s = this.s,
      p = s.player,
      b = deckOf(s, id),
      dim = dimensions(id);
    const dest = sideOf(b, p, dim.w, dim.d);
    this.climb = { id, from: { x: p.x, z: p.z }, y: p.y, elapsed: 0, offset: local(b, dest) };
    p.mode = "foot";
    p.deck = -2;
    s.boat.rescue = false;
    this.jumpSpeed = 0;
    this.say(id < 0 ? "Climbing aboard" : "Boarding " + ships[id].name);
  }
  takeWheel() {
    const { player: p, boat: b } = this.s;
    if (p.deck === -1 && near(p, world(b, helm.x, helm.z), 0.65)) {
      this.steer();
      return;
    }
    this.board(-1);
    if (this.climb) {
      this.climb.offset = helm;
      this.climb.steer = true;
    }
  }
  steer() {
    const { player: p, boat: b } = this.s;
    this.setDeck(-1, world(b, helm.x, helm.z));
    p.mode = "helm";
    p.yaw = b.yaw;
    b.pilot = false;
    b.rescue = false;
    this.heading = b.yaw;
    this.pitch = 0.17;
    this.freeLook = 0;
    if (!this.s.sailed) this.say("Head for the freighter and fire to disable it");
    this.s.sailed = true;
  }
  leaveHelm() {
    const { player: p, boat: b, team } = this.s;
    p.mode = "foot";
    b.pilot = team > 0 && Math.abs(b.speed) > 1;
    this.say(b.pilot ? "Crew at the wheel · walk the deck" : "Engine idling · step ashore or jump");
  }
  exitCar() {
    const s = this.s,
      p = s.player,
      c = s.cars[p.car];
    for (const j of [1, -1])
      for (const k of [0, 1.6, -1.6]) {
        const q = world(c, 1.82 * j, k);
        if (solid(q) || !onLand(q) || inside(q, house) || inside(q, manor)) continue;
        c.speed = 0;
        p.car = -1;
        this.setDeck(-2, q);
        return;
      }
    this.say("Doors blocked · move the car");
  }
  get friendly() {
    return inVault(this.s);
  }
  get atBoat() {
    return deckDistance(this.s.boat, this.s.player, skiff) < 2.65;
  }
  get shopOpen() {
    return this.s.time - this.lastHit >= 1.5;
  }
  actions(): Action[] {
    const s = this.s,
      p = s.player,
      b = s.boat;
    const actions: Action[] = [];
    const offer = (name: string, run: () => void) => actions.push({ name, run });
    const open = (name: string, panel: Panel) =>
      offer(name, () => {
        this.panel = panel;
      });
    if (this.climb || this.jumpSpeed) return actions;
    if (p.mode === "air") {
      offer("Land helicopter", () => {
        if (!onLand(p, -1.8) || solid(p, 2) || inside(p, house, 2) || inside(p, manor, 2))
          return this.say("Find open land beneath the helicopter");
        const landing = along(p, p.yaw, 2.5);
        if (solid(landing) || !onLand(landing)) return this.say("Find space to land");
        this.setDeck(-2, landing);
      });
      return actions;
    }
    if (p.mode === "car") {
      offer("Exit vehicle", () => this.exitCar());
      return actions;
    }
    if (p.mode === "helm") offer("Leave wheel", () => this.leaveHelm());
    if (p.mode === "foot" && this.friendly) {
      open("Open safe", "Safe");
      return actions;
    }
    if (p.deck >= 0) {
      const a = s.ships[p.deck];
      if (a.guards === 0 && a.loot > 0 && p.cargo.length < carry(s)) {
        offer("Take crate · " + a.loot + " left", () => {
          if (p.cargo.length >= carry(s)) return this.say("Hands full · return to your boat or a merchant");
          p.cargo.push((p.deck + a.loot) % 3);
          a.loot--;
          p.loose += 60;
          xp(s, 15);
          this.say("Crate taken · +60 loose coins");
        });
      }
    }
    if (p.mode === "foot" && p.deck === -2 && onLand(p)) {
      if (s.island && near(p, locations[9], 3.4))
        offer("Trade at Pearl Island", () => {
          this.shop = 4;
          this.panel = "Merchant";
        });
      if (s.chopper && near(p, s.air, 3.2))
        offer("Fly helicopter", () => {
          p.mode = "air";
          p.y = 16;
          p.yaw = s.air.yaw;
          this.heading = p.yaw;
          Object.assign(p, s.air);
        });
      for (const [i, l] of locations.entries()) {
        if (!near(p, l, 3.4) || i === 0) continue;
        if (l.type === "market") {
          offer("Trade · " + l.name.split(" ·")[0], () => {
            if (!this.shopOpen) return this.say("Escape the attack before trading");
            this.shop = i;
            this.panel = "Merchant";
          });
        } else if (l.type === "fleet") open("Boatyard", "Boatyard");
        else if (l.type === "shop") open("Outfitter", "Outfitter");
        else if (l.type === "pad" || l.type === "property" || i === 9) open(l.name, "Estate");
      }
      s.cars.forEach((c, i) => {
        if (!near(c, p, 3) || c.hp <= 0) return;
        offer("Steal vehicle", () => {
          p.mode = "car";
          p.car = i;
          Object.assign(p, { x: c.x, z: c.z, yaw: c.yaw });
          this.heading = c.yaw;
          if (s.enemies.some((e) => e.kind === "police" && near(e, c, 45) && clearPath(e, c))) s.stars = 32;
          this.say(s.stars ? "Police alerted · lose sight to escape" : "Vehicle taken");
        });
      });
    }
    // Give a boarding party the same reach on the return trip. A rotating
    // freighter can put its rail just beyond the normal swimming ladder.
    if (!this.atBoat && p.deck >= 0 && deckDistance(b, p, skiff) <= 5.5) {
      offer("Climb onto your boat", () => this.board(-1));
    }
    if (this.atBoat && p.mode !== "helm") {
      if (p.deck !== -1 && (p.mode === "swim" || p.deck >= 0))
        offer("Climb onto your boat", () => this.board(-1));
      else if (p.deck === -1 || docks.some((d) => inside(p, d))) offer("Take wheel", () => this.takeWheel());
      else offer("Board speedboat", () => this.board(-1));
      if (p.deck < 0 && p.cargo.length && b.cargo.length < boatCapacity(s))
        offer("Stow crate", () => {
          b.cargo.push(p.cargo.pop()!);
          this.say("Crate stowed on board");
        });
      if (p.deck < 0 && p.cargo.length < carry(s) && b.cargo.length)
        offer("Unload crate", () => {
          p.cargo.push(b.cargo.shift()!);
          this.say("Crate in hand · take it to a merchant");
        });
    }
    s.ships.forEach((a, i) => {
      if (i === p.deck || a.respawn > 0 || deckDistance(a, p, ships[i]) > (p.mode === "helm" ? 5.5 : 3.2))
        return;
      offer("Board " + ships[i].name, () => {
        b.speed = 0;
        b.pilot = false;
        this.board(i);
      });
    });
    if (p.mode === "swim" && onLand(p, 1.7)) {
      offer("Climb ashore", () => {
        for (let i = 0; i < 24; i++) {
          const q = along(p, (i * Math.PI) / 12, 1.85);
          if (onLand(q) && !solid(q)) {
            this.setDeck(-2, q);
            return;
          }
        }
      });
    }
    if (p.deck === -1 && p.mode !== "helm" && docks.some((d) => inside(p, d, 3.6))) {
      const d = docks.find((d) => inside(p, d, 3.6))!;
      offer("Step onto pier", () => {
        this.setDeck(-2, { x: clamp(p.x, d.x - d.w / 2, d.x + d.w / 2 - 0.25), z: d.z });
        p.yaw = this.heading = -Math.PI / 2;
      });
    }
    return actions;
  }
  act(i = 0) {
    const a = this.actions()[i];
    if (a) this.change(a.run);
  }
  private boats(dt: number, ctrl: Controls) {
    const s = this.s,
      p = s.player,
      b = s.boat;
    const aboard = p.deck !== -2;
    const rel = aboard ? local(deckOf(s, p.deck), p) : null;
    const atHelm = p.mode === "helm";
    b.rescue = p.mode === "swim" && s.team > 0 && !this.climb;
    if (atHelm) {
      b.yaw = wrap(b.yaw + ctrl.side * (1.25 + s.ranks[3] * 0.075) * dt);
      b.speed += ctrl.forward * (10 + s.ranks[3] * 1.2) * dt;
      b.speed = clamp(b.speed, -6, 16 + 2 * s.hull);
      if (!ctrl.forward) b.speed *= Math.exp(-1.7 * dt);
    } else if (b.rescue) {
      b.pilot = false;
      const gap = distance(b, p);
      const angle = bearing(b, p);
      // Slow into a broadside stop, leaving open water around the swimmer.
      const want = angle + (gap < 6 ? 1.57 * clamp((6 - gap) / 3, 0, 1) : 0);
      b.yaw = wrap(b.yaw + clamp(wrap(want - b.yaw), -dt * 2.8, dt * 2.8));
      b.speed = gap < 3.25 ? 0 : clamp((gap - 3.2) * 1.1, 0, 13) * Math.max(0, Math.cos(angle - b.yaw));
      if (gap < 4.5 && gap > 2.8) {
        const target = along(p, angle + Math.PI, 2.8);
        const nudged = { x: b.x + (target.x - b.x) * dt * 2, z: b.z + (target.z - b.z) * dt * 2 };
        if (!onLand(nudged, 1.8)) Object.assign(b, nudged);
      }
    } else if (!b.pilot || p.deck !== -1 || !s.team) {
      b.pilot = false;
      b.speed *= Math.exp(-4 * dt);
    } else b.speed = clamp(b.speed, -3, 7);
    const q = along(b, b.yaw, b.speed * dt);
    // Test the bow and stern as well as the centre. Allow a grounded boat
    // to reverse away, including after turning alongside a quay.
    const blocked =
      [-1.94, 0, 1.94].some((z) => {
        const from = along(b, b.yaw, z),
          to = along(q, b.yaw, z);
        return (
          !inland(to) ||
          (onLand(to, 1.85) && !onLand(from, 1.85)) ||
          s.ships.some(
            (a, i) =>
              !a.respawn &&
              deckDistance(a, to, ships[i]) < 1.87 &&
              deckDistance(a, to, ships[i]) < deckDistance(a, from, ships[i]),
          )
        );
      }) || onLand(q, 1.85);
    if (!blocked) Object.assign(b, q);
    else {
      b.pilot = false;
      b.speed = 0;
    }
    s.ships.forEach((a, i) => {
      const d = ships[i];
      if (a.respawn > 0) {
        if (s.time >= a.respawn && distance(a, p) > 46) s.ships[i] = vessel(i);
        return;
      }
      if (a.loot === 0 && a.guards === 0 && distance(a, p) > 44) {
        a.respawn = s.time + 32;
        return;
      }
      if (a.hp <= 0 || deckDistance(a, b, d) < 6) return;
      a.phase += dt * d.speed * 0.09;
      a.x = d.x + Math.sin(a.phase) * 12;
      a.z = d.z + (Math.cos(a.phase) - 1) * 7;
      a.yaw = Math.atan2(12 * Math.cos(a.phase), 7 * Math.sin(a.phase));
    });
    if (aboard && rel) {
      const ship = deckOf(s, p.deck);
      Object.assign(p, world(ship, rel.x, rel.z));
      p.y = deckHeight(ship, p.deck, s.time);
    }
    if (atHelm) {
      p.yaw = b.yaw;
      this.follow(dt, b.yaw);
    }
  }
  private follow(dt: number, yaw: number) {
    if (this.freeLook <= 0)
      this.heading = wrap(this.heading + wrap(yaw - this.heading) * (1 - Math.exp(-7 * dt)));
  }
  private travel(dt: number, c: Controls) {
    const s = this.s,
      p = s.player;
    if (p.mode === "air") {
      p.yaw = wrap(p.yaw + c.side * dt * 1.7);
      const q = along(p, p.yaw, dt * c.forward * 28);
      if (inland(q)) Object.assign(p, q);
      Object.assign(s.air, { x: p.x, z: p.z, yaw: p.yaw });
      p.y = 18;
      this.follow(dt, p.yaw);
      return;
    }
    if (p.mode === "car") {
      const car = s.cars[p.car];
      car.speed = clamp(car.speed + c.forward * 16 * dt, -8, 23);
      car.speed *= Math.exp(-dt * (c.forward ? 0.18 : 3));
      car.yaw = wrap(car.yaw + c.side * 1.8 * dt * (car.speed < -0.2 ? -1 : 1));
      const q = along(car, car.yaw, car.speed * dt);
      if (!solid(q, 1.25) && onLand(q, -1.2) && !inside(q, house, 1.5) && !inside(q, manor, 1.5))
        Object.assign(car, q);
      else car.speed = 0;
      Object.assign(p, { x: car.x, z: car.z, yaw: car.yaw });
      this.follow(dt, car.yaw);
      return;
    }
    if (p.mode === "helm") return;
    if (this.climb) {
      const a = this.climb,
        d = deckOf(s, a.id),
        dest = world(d, a.offset.x, a.offset.z);
      const t = clamp((a.elapsed += dt) / 0.48, 0, 1);
      p.x = a.from.x + (dest.x - a.from.x) * t;
      p.z = a.from.z + (dest.z - a.from.z) * t;
      p.y = a.y + (deckHeight(d, a.id, s.time) - a.y) * t + Math.sin(t * Math.PI) * 0.62;
      if (t === 1) {
        if (a.steer) this.steer();
        else this.setDeck(a.id, dest);
        this.dirty = true;
      }
      return;
    }
    const swim = p.mode === "swim";
    const moving = c.side || c.forward;
    const sprint = moving && c.run && p.stamina > 0;
    p.stamina = clamp(p.stamina + (sprint ? -24 / (1 + s.ranks[0] * 0.15) : 18) * dt, 0, 100);
    const speed = ((swim ? 3.25 : 4.8) * (sprint ? 1.68 : 1)) / (1 + 0.06 * p.cargo.length);
    const v = Math.min(1, Math.hypot(c.side, c.forward)) * speed * dt;
    if (moving) {
      p.yaw = this.heading + Math.atan2(c.side, c.forward);
      if (p.deck === -2 && p.mode === "foot" && s.time > this.lastStep + 0.42 && !this.jumpSpeed) {
        this.events.push({ kind: "step" });
        this.lastStep = s.time;
      }
    }
    if (c.jump && !swim && !this.jumpSpeed) {
      const b = s.boat;
      const ship = p.deck >= 0 ? s.ships[p.deck] : null;
      this.drift =
        p.deck === -1
          ? along({ x: 0, z: 0 }, b.yaw, b.speed)
          : ship && ship.hp > 0
            ? along({ x: 0, z: 0 }, ship.yaw, ships[p.deck].speed)
            : { x: 0, z: 0 };
      this.jumpSpeed = 6.45;
      this.jumpLock = 0.18;
      p.deck = -2;
      this.events.push({ kind: "jump" });
    }
    const old = { x: p.x, z: p.z };
    slide(
      p,
      { x: Math.sin(p.yaw) * v + this.drift.x * dt, z: -Math.cos(p.yaw) * v + this.drift.z * dt },
      (q) =>
        !solid(q) &&
        (s.manor || !inside(q, manor)) &&
        !s.cars.some((car) => {
          if (car.hp <= 0 || distance(q, car) > 2.62) return false;
          const pos = local(car, q);
          return Math.abs(pos.x) < 1.13 && Math.abs(pos.z) < 2.28 && distance(car, q) < distance(car, p);
        }),
    );
    if (p.deck >= 0) {
      const a = s.ships[p.deck],
        d = ships[p.deck],
        l = local(a, p);
      const cabin = l.z > d.d * 0.16 && l.z < d.d * 0.39 && Math.abs(l.x) < d.w * 0.36;
      const stack =
        d.type !== "yacht" &&
        l.z < -d.d * 0.085 &&
        l.z > -d.d * 0.34 &&
        Math.abs(l.x) < d.w * 0.37 &&
        Math.abs(l.x) > d.w * 0.09;
      if (cabin || stack) Object.assign(p, old);
    }
    this.jumpLock -= dt;
    if (this.jumpSpeed) {
      this.jumpSpeed -= dt * 16;
      p.y += dt * this.jumpSpeed;
      if (this.jumpSpeed > 0 || this.jumpLock > 0) return;
    }
    if (swim) {
      p.y = seaHeight(p.x, p.z, s.time) - 1.14;
      // Swim against a hull to climb; never tunnel underneath a deck.
      if (
        onLand(p) ||
        pointOnDeck(s.boat, p, skiff) ||
        s.ships.some((a, i) => !a.respawn && pointOnDeck(a, p, ships[i]))
      )
        Object.assign(p, old);
      return;
    }
    for (let i = -1; i < s.ships.length; i++) {
      if (i >= 0 && s.ships[i].respawn) continue;
      const a = deckOf(s, i);
      const height = deckHeight(a, i, s.time);
      if (pointOnDeck(a, p, dimensions(i)) && p.y <= height + 0.42 && p.y >= height - 0.58) {
        this.setDeck(i, p);
        return;
      }
    }
    if (onLand(p) || (!this.jumpSpeed && docks.some((d) => inside(p, d, 0.22)) && this.atBoat)) {
      if (p.y <= 1.38) this.setDeck(-2, p);
      return;
    }
    if (this.jumpSpeed && p.y > 0) return;
    this.jumpSpeed = 0;
    this.drift = { x: 0, z: 0 };
    p.mode = "swim";
    p.deck = -2;
    p.y = -1.12;
    this.say(s.team ? "Your crew is coming alongside" : "Swim to the boat or pier to climb up");
  }

  private hurt(amount: number, attacker: Point) {
    const s = this.s,
      p = s.player;
    if (this.friendly) return;
    this.lastHit = s.time;
    this.lastFoe = attacker;
    if (this.panel === "Merchant") {
      this.panel = null;
      this.say("Trade interrupted · get clear");
    }
    this.events.push({ kind: "impact", from: { ...attacker }, to: { x: p.x, z: p.z } });
    if (p.deck === -1) s.boat.hp -= amount;
    else if (p.mode === "car") {
      const car = s.cars[p.car];
      car.hp -= amount;
      if (car.hp <= 0) {
        this.exitCar();
        if (p.mode === "car") {
          p.mode = "foot";
          p.car = -1;
        }
        p.hp -= 22;
      }
    } else p.hp -= amount;
  }
  private fight(a: Vessel | Enemy, amount: number, guard?: number) {
    const s = this.s,
      p = s.player;
    if ("guards" in a) {
      const id = s.ships.indexOf(a),
        d = ships[id];
      if (a.hp > 0 && p.deck !== id) {
        a.hp = Math.max(0, a.hp - amount * 1.5);
        if (a.hp === 0) {
          this.say("Engines disabled · board or keep firing");
          xp(s, 12);
          this.events.push({ kind: "boom" });
        }
      } else if (a.guards > 0) {
        const living = livingGuards(a);
        a.guardMask = guard === undefined ? living & (living - 1) : living & ~(1 << guard);
        a.guards--;
        p.loose += 40;
        xp(s, 24);
        if (!a.guards) {
          this.say("Deck clear · board to collect cargo");
          if (d.type === "boss") {
            p.loose += 950;
            if (!s.bosses.includes(d.name)) s.bosses.push(d.name);
            advance(s, 4);
          }
        } else this.say(a.guards + " guards left on " + d.name);
        advance(s, 2);
      }
    } else {
      a.hp -= amount;
      if (a.kind === "police") s.stars = 32;
      if (a.hp <= 0) {
        a.recover = s.time + 35;
        p.loose += 80;
        xp(s, 30);
        this.say("Rival down · +80 loose coins");
        advance(s, 2);
      }
    }
    this.dirty = true;
  }
  private crewTarget(range: number) {
    const s = this.s,
      p = s.player;
    let best = Infinity,
      who: Vessel | Enemy | undefined;
    const consider = (a: Vessel | Enemy, dist: number) => {
      if (dist > range || dist >= best || !clearPath(p, a)) return;
      best = dist;
      who = a;
    };
    for (const a of s.enemies)
      if (a.hp > 0 && (a.kind !== "police" || s.stars > 0)) consider(a, distance(a, p));
    s.ships.forEach((a, i) => {
      if (!a.respawn && a.guards > 0) consider(a, deckDistance(a, p, ships[i]));
    });
    return who;
  }
  private rivals(e: Enemy, dt: number) {
    const s = this.s,
      p = s.player;
    if (e.hp <= 0) {
      if (s.time > e.recover && !near(e.home, p, 15)) Object.assign(e, e.home, { hp: 60, wake: 0 });
      return;
    }
    const police = e.kind === "police";
    const gap = distance(p, e),
      alert = !police || s.stars > 0;
    const sees = alert && gap < (police ? 55 : 22) && !this.friendly && clearPath(e, p);
    if (sees) e.wake = 6;
    else e.wake = Math.max(0, e.wake - dt);
    const chase = e.wake > 0 && alert && !this.friendly;
    const dest = chase ? p : along(e.home, s.time * 0.3 + e.home.x, 4);
    e.yaw = bearing(e, dest);
    if (!sees || gap > 8) {
      const speed = (chase ? 4.1 : 1.15) * dt;
      const step = along({ x: 0, z: 0 }, e.yaw, speed);
      slide(
        e,
        step,
        (q) => onLand(q, -0.35) && !solid(q) && !inside(q, house, 0.7) && !inside(q, manor, 0.7),
      );
    }
    e.reload -= dt;
    if (sees && gap < 18 && e.reload < 0 && p.mode !== "air") {
      this.hurt(police ? 8 : 7, e);
      e.reload = 1.8;
    }
  }
  private battle(dt: number, c: Controls, now: number) {
    const s = this.s,
      p = s.player;
    s.stars = Math.max(0, s.stars - dt * (this.friendly ? 5 : 1));
    for (const e of s.enemies) this.rivals(e, dt);
    for (const [i, a] of s.ships.entries()) {
      if (!a.guards || a.respawn) continue;
      a.reload -= dt;
      const gap = deckDistance(a, p, ships[i]);
      if (p.deck !== -1 && a.reload <= 0 && deckDistance(a, s.boat, ships[i]) < 20 && gap > 30) {
        s.boat.hp -= 8;
        a.reload = 2;
      }
      if (!this.friendly && gap < 29 && a.reload <= 0 && clearPath(a, p) && p.mode !== "air") {
        this.hurt(ships[i].type === "boss" ? 16 : 9, a);
        a.reload = (a.hp > 0 ? 1.5 : 2.2) + 0.25 * i;
      }
      if (gap >= 29 && a.reload < 0.65) a.reload = 0.65;
    }
    if (!this.friendly && p.mode !== "swim" && !this.climb) {
      const aboard = p.mode === "helm" || p.mode === "air";
      if (c.fire && s.time - this.lastShot >= (aboard ? 0.38 : s.rifle ? 0.16 : 0.32)) {
        this.lastShot = s.time;
        const ray = this.sight?.() ?? new Ray();
        if (!this.sight) {
          // Before the first render, sight straight ahead from the muzzle.
          ray.origin.set(p.x, p.y + 1.38, p.z);
          ray.direction.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
        }
        const range = (aboard ? 68 : s.rifle ? 52 : 32) + s.ranks[2] * 2;
        const { target, to, guard } = aimShot(s, ray, range);
        if (p.mode === "foot") p.yaw = bearing(p, to);
        this.events.push({
          kind: "shoot",
          from: { x: p.x, z: p.z },
          to,
          weapon: aboard || s.rifle ? "rifle" : "pistol",
        });
        if (target) {
          this.lastStrike = s.time;
          this.fight(target, (aboard ? 24 : s.rifle ? 31 : 21) + s.ranks[2] * 4, guard);
        }
      }
      const support = s.fleet.filter((v) => v.arrives > 0 && v.arrives <= now && v.supportUntil > now);
      const force = (p.deck === -1 ? s.team : 0) + support.length * 2;
      if (force && s.time > this.lastCrewShot + Math.max(0.36, 2.4 - force * 0.27 - s.ranks[6] * 0.09)) {
        const a = this.crewTarget(34);
        if (a) {
          this.lastCrewShot = s.time;
          const src = support.length ? this.escorts[s.fleet.indexOf(support[0])] : s.boat;
          this.events.push({
            kind: "shoot",
            weapon: "crew",
            from: { x: src.x, z: src.z },
            to: { x: a.x, z: a.z },
          });
          this.fight(a, 13 + force * 2 + s.ranks[6]);
        }
      }
    }
    if (c.repair && s.time > this.lastRepair + 0.2) {
      const v = p.mode === "car" ? s.cars[p.car] : this.atBoat ? s.boat : null;
      if (v) {
        v.hp = Math.min(v === s.boat ? maxHull(s) : 110, v.hp + 4 + s.ranks[4]);
        this.lastRepair = s.time;
      }
    }
    if (s.boat.hp <= 0) this.fallBack(true);
    else if (p.hp <= 0) this.fallBack(false);
    else if (p.hp < maxHP(s) && (this.friendly || s.time - this.lastHit > 9))
      p.hp = Math.min(maxHP(s), p.hp + dt * (this.friendly ? 25 : 3));
  }
  step(dt: number, c: Controls, now: number) {
    const s = this.s;
    if (now - this.lastPay >= 500) {
      this.lastPay = now;
      if (settle(s, now)) {
        this.dirty = true;
        this.messageUntil = s.time + 4;
        this.events.push({ kind: "coin" });
      }
    }
    if (this.panel && this.panel !== "Merchant") return;
    s.time += dt;
    const p = s.player;
    // Keep a deliberate aim while stationary or firing. Resume chase view when travelling.
    if (c.forward || c.side) this.freeLook -= dt;
    if (c.fire && this.freeLook > 0) this.freeLook = 1.4;
    if (c.look) this.look(c.look * dt * 2.4, 0);
    this.boats(dt, c);
    this.travel(dt, c);
    navigate(this.escorts, s, dt, now);
    const before = s.notice;
    this.battle(dt, c, now);
    for (const l of locations) {
      if (!near(l, p, 4) || s.discoveries.includes(l.name) || p.mode === "air") continue;
      s.discoveries.push(l.name);
      xp(s, 22);
      this.dirty = true;
      this.say(l.name + " · +22 XP");
    }
    if (s.job === 1 && near(islands[0], p, islands[0].r) && p.mode === "foot" && p.deck === -2) {
      advance(s, 1);
      this.dirty = true;
    }
    if (s.notice !== before) this.messageUntil = s.time + 3.4;
    if (level(s) > this.lastLevel) {
      this.lastLevel = level(s);
      this.say("Level " + level(s) + " · spend skill points in Abilities");
    }
  }
  objective(): { name: string; dest: Point; detail: string } {
    const s = this.s,
      p = s.player,
      b = s.boat;
    const byJob =
      s.job === 1
        ? locations[8]
        : s.job === 4
          ? s.ships[3]
          : (s.ships.find((a) => !a.respawn && a.loot) ?? s.ships[0]);
    if (this.chosen === -2) return { name: "Your speedboat", dest: b, detail: "Waypoint" };
    if (this.chosen >= 0) {
      const place = locations[this.chosen];
      if (place) return { name: place.name, dest: place, detail: "Waypoint" };
    }
    if (this.target) return { name: "Chart marker", dest: this.target, detail: "Waypoint" };
    if (this.friendly) return { name: "Open the safe", dest: home, detail: "Sheltered" };
    if (p.mode === "swim") return { name: "Climb aboard", dest: b, detail: "Overboard" };
    if ((p.cargo.length || b.cargo.length) && p.deck < 0) {
      if (p.mode === "helm") return { name: "Return to the pier", dest: pier, detail: "Cargo aboard" };

      if (!p.cargo.length) return { name: "Unload the hold", dest: b, detail: "Cargo aboard" };
      return { name: "Sell to Ayaan", dest: locations[1], detail: "Cargo in hand" };
    }
    if (p.deck >= 0 && p.cargo.length >= carry(s))
      return { name: "Back to your boat", dest: b, detail: "Hands full" };
    if (s.job === 1 && p.deck < 0)
      return { name: "Reach Beacon Cay", dest: locations[8], detail: "Pilot’s log" };
    if (p.deck >= 0) {
      const a = s.ships[p.deck];
      return {
        name: a.guards ? "Defeat the guards" : a.loot ? "Collect cargo" : "Back to your boat",
        dest: a.loot ? a : b,
        detail: ships[p.deck].name,
      };
    }
    if (p.mode === "helm" || p.mode === "air") {
      if ("guards" in byJob) {
        const i = s.ships.indexOf(byJob);
        return {
          name: byJob.guards ? "Attack " + ships[i].name : "Board " + ships[i].name,
          dest: byJob,
          detail: byJob.guards ? "Fire at will" : "Deck clear",
        };
      }
    }
    return { name: "Take the wheel", dest: b, detail: s.sailed ? "Your boat" : "First voyage" };
  }
}
