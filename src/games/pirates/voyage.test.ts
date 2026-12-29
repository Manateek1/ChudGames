import { afterEach, describe, expect, it } from "vitest";
import { selectProfile } from "../../engine/profileStorage";
import {
  start,
  buy,
  rankUp,
  points,
  level,
  dispatch,
  recall,
  settle,
  vault,
  sell,
  worth,
  maxHP,
  maxHull,
} from "./empire";
import { Voyage, neutral, type Controls } from "./simulation";
import { locations, home, helm, local, distance, deckDistance, skiff, house, inHouse, inside } from "./world";
import { SaveSlot, decode, saveQuality, readQuality } from "./storage";
import { Fidelity } from "./quality";

function run(v: Voyage, seconds: number, keys: Partial<Controls> = {}) {
  const input = { ...neutral, ...keys };
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    v.step(1 / 60, input, Math.round(v.s.time * 1000));
    input.jump = false;
  }
}
function interact(v: Voyage, label: string) {
  const index = v.actions().findIndex((a) => a.name.includes(label));
  expect(index, label + " missing from " + v.actions().map((a) => a.name)).toBeGreaterThanOrEqual(0);
  v.act(index);
}
afterEach(() => {
  selectProfile(undefined);
  localStorage.clear();
});

describe("continuous travel", () => {
  it("steps from the dock onto the deck, takes the helm and walks while the crew steers", () => {
    const s = start("Asha"),
      v = new Voyage(s);
    v.heading = 0;
    run(v, 0.26, { forward: 1 });
    run(v, 0.47, { side: 1 });
    expect(s.player.deck).toBe(-1);
    expect(buy(s, "hire")).toBe(true);
    interact(v, "Take wheel");
    run(v, 0.55);
    expect(s.player.mode).toBe("helm");
    run(v, 1.5, { forward: 1 });
    const b = s.boat,
      where = b.z;
    interact(v, "Leave wheel");
    run(v, 0.2, { side: 1 });
    expect(b.z).toBeLessThan(where - 1);
    expect(local(b, s.player).x).toBeGreaterThan(helm.x + 0.7);
    expect(s.player.deck).toBe(-1);
    expect(b.pilot).toBe(true);
  });
  it("can raid a freighter from the starter boat and transfer each crate just once", () => {
    const s = start("Sagal"),
      v = new Voyage(s);
    interact(v, "Take wheel");
    run(v, 0.55);
    run(v, 0.25, { side: 1, forward: 1, fire: true });
    run(v, 5.2, { forward: 1, fire: true });
    expect(s.ships[0]).toMatchObject({ hp: 0, guards: 0 });
    interact(v, "Board Bari");
    run(v, 0.6);
    expect(s.player.deck).toBe(0);
    interact(v, "Take crate");
    expect(v.actions().some((a) => a.name.includes("Take crate"))).toBe(false);
    expect(s.player.cargo).toEqual([0]);
    expect(s.ships[0].loot).toBe(2);
    interact(v, "Climb onto your boat");
    run(v, 0.6);
    interact(v, "Stow crate");
    expect(s.player.cargo).toEqual([]);
    expect(s.boat.cargo).toEqual([0]);
    interact(v, "Unload crate");
    expect(s.player.cargo).toEqual([0]);
    expect(s.boat.cargo).toEqual([]);
  });
  it("reaches the skiff from a rotated rail even outside swimming range", () => {
    const s = start("Sagal"),
      v = new Voyage(s);
    Object.assign(s.boat, { x: 20.76, z: -58.53, yaw: 0.3125 });
    Object.assign(s.ships[0], { x: 25.8, z: -72.9, yaw: 1.24, hp: 0, guards: 0 });
    v.setDeck(0, { x: 23.74, z: -64.92 });
    s.player.cargo = [0];
    expect(v.atBoat).toBe(false);
    expect(v.actions()[0].name).toBe("Climb onto your boat");
    v.act();
    run(v, 0.6);
    expect(s.player.deck).toBe(-1);
    expect(s.player.cargo).toEqual([0]);
  });

  it("moves a climber with a passing ship, then preserves the deck offset", () => {
    const s = start("Asha"),
      v = new Voyage(s),
      ship = s.ships[1];
    Object.assign(s.player, { x: ship.x, z: ship.z + 4.8, mode: "swim", y: -1 });
    interact(v, "Board The Opal");
    run(v, 0.55);
    const relative = local(ship, s.player),
      x = s.player.x;
    run(v, 1);
    expect(s.player.deck).toBe(1);
    expect(s.player.x).not.toBeCloseTo(x);
    expect(local(ship, s.player).z).toBeCloseTo(relative.z);
  });
  it.each([0, 1])("recovers after missing a jump off a turning deck with %i deckhands", (team) => {
    const s = start("Asha"),
      v = new Voyage(s);
    s.team = team;
    s.boat.x = 53;
    v.steer();
    run(v, 0.9, { forward: 1, side: 1 });
    v.leaveHelm();
    run(v, 1.03, { jump: true, side: 1, run: true });
    expect(s.player.mode).toBe("swim");
    if (team) {
      run(v, 1.3, { side: 1, run: true });
      run(v, 9);
      expect(s.boat.rescue).toBe(true);
      expect(deckDistance(s.boat, s.player, skiff)).toBeLessThan(2.65);
    } else {
      run(v, 1);
      expect(Math.abs(s.boat.speed)).toBeLessThan(0.12);
      expect(distance(s.player, s.boat)).toBeLessThan(14);
      v.heading = Math.atan2(s.boat.x - s.player.x, s.player.z - s.boat.z);
      run(v, 3, { forward: 1 });
    }
    interact(v, "Climb onto your boat");
    run(v, 0.6);
    expect(s.player.deck).toBe(-1);
    expect(s.boat.rescue).toBe(false);
  });
  it("keeps the same boat when going ashore and uses an unblocked car door", () => {
    const s = start("Asha"),
      v = new Voyage(s);
    v.steer();
    v.leaveHelm();
    const boat = s.boat;
    interact(v, "Step onto pier");
    run(v, 0.25);
    expect(s.player.deck).toBe(-2);
    expect(s.boat).toBe(boat);
    const car = s.cars[0];
    Object.assign(car, { x: -24.75, z: -22, yaw: Math.PI });
    v.setDeck(-2, car);
    interact(v, "Steal vehicle");
    expect(s.stars).toBeGreaterThan(0);
    interact(v, "Exit vehicle");
    expect(s.player.x).toBeGreaterThan(car.x);
    expect(s.player.mode).toBe("foot");
  });
  it("flies, refuses to land at sea and lands on clear ground", () => {
    const s = start("Idris"),
      v = new Voyage(s);
    s.bank = 20000;
    buy(s, "chopper");
    v.setDeck(-2, s.air);
    interact(v, "Fly helicopter");
    run(v, 2, { forward: 1 });
    interact(v, "Land");
    expect(s.player.mode).toBe("air");
    run(v, 2, { forward: -1 });
    interact(v, "Land");
    expect(s.player.mode).toBe("foot");
  });
});

describe("risk, growth and safehouse", () => {
  it("only protects what is indoors, even when attacked at the doorway or reloaded", () => {
    const s = start("Hodan"),
      v = new Voyage(s);
    v.setDeck(-2, { x: -25, z: 0 });
    v.heading = -Math.PI / 2;
    Object.assign(s.enemies[0], { x: -23, z: 0, reload: 0.35 });
    run(v, 0.5, { forward: 1, run: true });
    expect(inHouse(s.player)).toBe(true);
    s.player.cargo = [0];
    s.player.loose = 500;
    s.boat.cargo = [1];
    expect(vault(s, "deposit")).toBe(true);
    expect(vault(s, "store")).toBe(true);
    s.boat.hp = 0;
    run(v, 5, { fire: true });
    expect(s.enemies.every((e) => !inside(e, house))).toBe(true);
    expect(s.boat.cargo).toEqual([]);
    expect(s.player.hp).toBe(maxHP(s));
    expect(s.bank).toBe(1000);
    const copy = decode(JSON.stringify(s))!;
    expect(new Voyage(copy).friendly).toBe(true);
    expect(copy.locker).toEqual([0]);
    expect(vault(copy, "withdraw")).toBe(true);
    expect(copy.player.cargo).toEqual([0]);
  });
  it("sinking at sea loses exposed loot but keeps purchases, levels and secured holdings", () => {
    const s = start("Hodan"),
      v = new Voyage(s);
    s.bank = 20000;
    s.xp = 400;
    s.locker = [1];
    buy(s, "rifle");
    buy(s, "hull");
    buy(s, "fleet");
    rankUp(s, 7);
    const bank = s.bank;
    s.boat.x = 35;
    v.steer();
    s.boat.cargo.push(0);
    s.player.loose = 680;
    s.boat.hp = 0;
    run(v, 0.05);
    expect(v.friendly).toBe(true);
    expect(s).toMatchObject({ bank, locker: [1], rifle: true, hull: 1, xp: expect.any(Number) });
    expect(s.fleet).toHaveLength(1);
    expect(s.boat.hp).toBe(maxHull(s));
    expect(s.boat.cargo).toEqual([]);
    expect(s.player).toMatchObject({ hp: 115, loose: 0, cargo: [] });
  });
  it("interrupts an exposed trade, then secures a single accepted payment across defeat", () => {
    const s = start("Nimco"),
      v = new Voyage(s);
    s.job = 2;
    s.player.cargo = [0];
    v.setDeck(-2, locations[1]);
    expect(worth(s, [0], 1)).toBe(800);
    expect(worth(s, [0], 2)).toBe(1200);
    interact(v, "Trade");
    Object.assign(s.enemies[0], { x: -13, z: -16, reload: 0 });
    run(v, 0.02);
    expect(v.panel).toBeNull();
    expect(s.player.cargo).toEqual([0]);
    expect(s.bank).toBe(500);
    expect(v.shopOpen).toBe(false);
    s.enemies[0].hp = 0;
    run(v, 2);
    interact(v, "Trade");
    expect(sell(s, v.shop)).toBe(true);
    expect(sell(s, v.shop)).toBe(false);
    s.player.hp = 0;
    v.panel = null;
    run(v, 0.05);
    expect(s.bank).toBe(1300);
    expect(distance(s.player, home)).toBeCloseTo(0);
  });
  it("earns skills by trading and can eventually master all eight concurrently", () => {
    const s = start("Asha"),
      v = new Voyage(s);
    v.setDeck(-2, locations[1]);
    s.player.cargo = [0];
    sell(s, 1);
    expect(points(s)).toBe(1);
    expect(rankUp(s, 3)).toBe(true);
    expect(rankUp(s, 3)).toBe(false);
    s.name = "Dillon";
    s.outfit = 2;
    const next = decode(JSON.stringify(s))!;
    expect(level(next)).toBe(2);
    expect(next.ranks[3]).toBe(1);
    next.xp = 8000;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 10; j++) rankUp(next, i);
    expect(next.ranks).toEqual(Array(8).fill(10));
    expect(points(next)).toBe(0);
  });
});

describe("fleet clocks, profiles and performance", () => {
  function contract() {
    const s = start("Warsame");
    s.bank = 1100;
    buy(s, "fleet");
    dispatch(s, 0, 3, 0);
    return s;
  }
  it("pays once on return and ignores an old recall after reassignment", () => {
    const s = contract(),
      m = s.fleet[0].mission!;
    expect(recall(s, 0, m.id, m.ends)).toBe(false);
    expect(s.bank).toBe(10000);
    expect(settle(s, m.ends + 5000)).toBe(0);
    dispatch(s, 0, 0, m.ends);
    expect(recall(s, 0, m.id, m.ends + 5001)).toBe(false);
    expect(s.fleet[0].mission?.job).toBe(0);
    expect(settle(s, m.ends + 61000)).toBe(320);
  });
  it("forfeits only the unfinished job and delivers real backup", () => {
    const s = contract(),
      m = s.fleet[0].mission!;
    s.bank = 770;
    expect(recall(s, 0, m.id, m.ends - 1)).toBe(true);
    expect(settle(s, m.ends + 100)).toBe(0);
    expect(s.bank).toBe(770);
    expect(dispatch(s, 0, 0, m.ends + 100)).toBe(false);
    const v = new Voyage(s);
    s.boat.x = 19;
    s.boat.z = -50;
    v.steer();
    for (let i = 0; i < 140; i++) v.step(1 / 60, neutral, m.ends + 7000 + i * 16);
    expect(s.ships[0].hp).toBeLessThan(105);
    expect(v.escorts[0].support).toBe(true);
    expect(distance(v.escorts[0], s.player)).toBeLessThan(15);
  });
  it("blocks stale tabs and owner changes, and keeps quality local to the browser", () => {
    const first = new SaveSlot(),
      s = contract();
    expect(first.save(s)).toBe(true);
    const second = new SaveSlot(),
      duplicate = second.current()!;
    first.resume(s, 3600000);
    second.resume(duplicate, 3600000);
    expect(second.error).toContain("elsewhere");
    expect(new SaveSlot().current()?.bank).toBe(10000);
    saveQuality("Ultra");
    selectProfile("other");
    expect(first.save(s)).toBe(false);
    expect(new SaveSlot().current()).toBeNull();
    expect(readQuality()).toBe("Ultra");
  });
  it("reduces quality under load, recovers slowly and leaves manual choices fixed", () => {
    const q = new Fidelity("Auto", false);
    for (let i = 0; i < 44; i++) q.sample(40);
    expect(q.tier).toBe(1);
    for (let i = 0; i < 600; i++) q.sample(16);
    expect(q.tier).toBe(2);
    q.select("Ultra");
    for (let i = 0; i < 300; i++) q.sample(70);
    expect(q.tier).toBe(3);
  });
});
