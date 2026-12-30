import { describe, expect, it } from "vitest";
import { Ray, Vector3 } from "three";
import { aimShot, guardOffset } from "./aim";
import { enemy, maxHull, names, recall, start } from "./empire";
import { navigate } from "./fleet";
import { neutral, Voyage, type Controls } from "./simulation";
import { decode } from "./storage";
import { atCounter, blockedByCar } from "./traffic";
import {
  airfield,
  deckBlocked,
  distance,
  home,
  inland,
  local,
  locations,
  manor,
  onLand,
  ships,
  world,
} from "./world";

function play(v: Voyage, seconds: number, controls: Partial<Controls> = {}) {
  const input = { ...neutral, ...controls };
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    v.step(1 / 60, input, v.s.time * 1000);
    input.jump = false;
  }
}

function reload(v: Voyage) {
  const saved = decode(JSON.stringify(v.checkpoint()));
  if (!saved) throw Error("Could not load voyage");
  return new Voyage(saved);
}

describe("interrupted voyages", () => {
  it("finishes boarding the helm after quitting halfway from the pier", () => {
    const v = new Voyage(start("Sagal"));
    v.act();
    play(v, 0.2);
    expect(v.climb?.steer).toBe(true);
    const copy = reload(v);
    play(copy, 0.4);
    expect(copy.s.player).toMatchObject({ deck: -1, mode: "helm" });
    expect(copy.climb).toBeNull();
  });

  it("preserves a jump, its momentum, sight direction, damage cooldown and chart pin", () => {
    const v = new Voyage(start("Asha"));
    v.steer();
    v.s.boat.speed = 6;
    v.leaveHelm();
    v.look(0.7, 0.21);
    v.target = { x: 64, z: -105 };
    v.lastHit = 0;
    play(v, 0.25, { jump: true, side: 1 });
    const copy = reload(v);
    expect(copy.objective().dest).toEqual(v.target);
    expect(copy.heading).toBe(v.heading);
    expect(copy.pitch).toBe(v.pitch);
    expect(copy.shopOpen).toBe(false);
    for (const game of [v, copy]) play(game, 0.8, { side: 1 });
    expect(copy.s.player).toEqual(v.s.player);
  });

  it("accepts old saves and discards an invalid transition without losing cargo", () => {
    const s = start("Asha");
    s.player.cargo = [1];
    expect(decode(JSON.stringify(s))).toEqual(s);
    const raw = new Voyage(s).checkpoint();
    const recovered = decode(JSON.stringify({ ...raw, passage: { ...raw.passage, climb: { id: 76 } } }));
    expect(recovered?.passage).toBeUndefined();
    expect(recovered?.player.cargo).toEqual([1]);
    expect(decode(JSON.stringify({ ...s, job: 99 }))).toBeNull();
    expect(
      decode(
        JSON.stringify({
          ...s,
          fleet: [{ name: "Cabdi", arrives: 0, supportUntil: 0, mission: { job: -1 } }],
        }),
      ),
    ).toBeNull();
  });

  it("does not repair through a fatal hit or replace the loss notice with discovery XP", () => {
    const s = start("Asha"),
      v = new Voyage(s);
    s.bank = 4500;
    s.xp = 95;
    s.locker = [1];
    s.player.loose = 1400;
    s.player.cargo = [1];
    Object.assign(s.boat, { x: 52, z: 15, hp: 4, cargo: [0] });
    Object.assign(s.ships[1], { x: 52, z: 1, hp: 0, reload: 0 });
    v.steer();
    play(v, 1, { repair: true });
    expect(s.player).toMatchObject({ mode: "foot", loose: 0, cargo: [], x: home.x, z: home.z });
    expect(s.boat).toMatchObject({ hp: maxHull(s), cargo: [] });
    expect(s).toMatchObject({ locker: [1], bank: 4500 });
    expect(s.notice).toContain("1,400 loose coins and 2 crates");
  });
});

describe("boarding and combat", () => {
  it.each([0, 1, 3])("can take a crate and return after boarding ship %i from the stern", (i) => {
    const s = start("Asha"),
      v = new Voyage(s),
      a = s.ships[i];
    Object.assign(a, { hp: 0, guards: 0, yaw: 0 });
    Object.assign(s.boat, world(a, 0, ships[i].d / 2 + 5.6));
    v.steer();
    expect(v.actions()[1].name).toBe("Board " + ships[i].name);
    v.act(1);
    play(v, 0.6);
    v.act();
    expect(v.actions()[0].name).toBe("Climb onto your boat");
    v.act();
    play(v, 0.6);
    expect(s.player.deck).toBe(-1);
    expect(s.player.cargo).toHaveLength(1);
  });

  it("cannot jump into a cabin, and can escape an old save inside one", () => {
    const s = start("Asha"),
      v = new Voyage(s),
      a = s.ships[0];
    Object.assign(a, { hp: 0, guards: 0, yaw: 0 });
    v.setDeck(0, world(a, 0, 4));
    v.heading = Math.PI;
    play(v, 1, { jump: true, forward: 1 });
    expect(s.player.deck).toBe(0);
    expect(deckBlocked(0, local(a, s.player))).toBe(false);
    v.setDeck(0, world(a, 0, 8));
    play(v, 1, { forward: -1 });
    expect(local(a, s.player).z).toBeLessThan(4.8);
  });

  it("uses the bridge as cover in both directions and tracks a surviving guard", () => {
    const s = start("Asha"),
      v = new Voyage(s),
      a = s.ships[0];
    Object.assign(a, { hp: 0, guards: 1, guardMask: 2, reload: 0, yaw: 0 });
    const slot = guardOffset(ships[0].w, 1);
    const guard = world(a, slot.x, slot.z);
    v.setDeck(0, world(a, 0, 13));
    const origin = new Vector3(s.player.x, 3, s.player.z);
    const ray = new Ray(origin, new Vector3(guard.x, 3, guard.z).sub(origin).normalize());
    expect(v.objective().dest).toEqual(guard);
    expect(aimShot(s, ray, 32).target).toBeUndefined();
    play(v, 0.5);
    expect(s.player.hp).toBe(100);
    v.setDeck(0, world(a, slot.x, 1));
    play(v, 0.1);
    expect(s.player.hp).toBeLessThan(100);
  });

  it("keeps the freighter clear of the pier over its entire orbit", () => {
    const s = start("Asha"),
      v = new Voyage(s),
      a = s.ships[0],
      d = ships[0];
    v.setDeck(-2, home);
    s.enemies = [];
    for (let frame = 0; frame < 3600; frame++) {
      v.step(1 / 60, neutral, (frame * 1000) / 60);
      for (const x of [-d.w / 2, d.w / 2])
        for (const z of [-d.d / 2, d.d / 2]) {
          if (onLand(world(a, x, z))) throw Error("Hull crossed the pier at frame " + frame);
        }
    }
    expect(a.phase).toBeGreaterThan(Math.PI * 2);
  });
});

describe("objectives and backup", () => {
  it("tracks live rivals and bosses, never ships awaiting respawn", () => {
    const s = start("Sagal"),
      v = new Voyage(s);
    v.steer();
    s.job = 2;
    s.ships[0].guards = 0;
    expect(v.objective().dest).toBe(s.ships[1]);
    s.job = 4;
    s.ships[3].guards = 0;
    expect(v.objective().name).toBe("Attack Captain Hodan");
    for (const a of s.ships) a.respawn = 5;
    expect(v.objective().name).toBe("Return to port");
  });

  it("does not credit officers to the rival mission", () => {
    const s = start("Sagal"),
      v = new Voyage(s);
    s.stars = 40;
    s.job = 2;
    s.count = 4;
    s.enemies = [enemy(0, -8, "police")];
    v.setDeck(-2, { x: 0, z: 0 });
    v.heading = 0;
    play(v, 0.9, { fire: true });
    expect(s.enemies[0].hp).toBeLessThanOrEqual(0);
    expect(s).toMatchObject({ job: 2, count: 4 });
  });

  it("retains the mission reward when also levelling up and points at the current safe", () => {
    const s = start("Asha"),
      v = new Voyage(s);
    s.xp = 55;
    s.job = 1;
    v.setDeck(-2, locations[8]);
    play(v, 0.2);
    expect(s.notice).toContain("+700 coins");
    expect(s.notice).toContain("Level 2");
    s.manor = true;
    v.setDeck(-2, manor);
    expect(v.objective().dest).toBe(manor);
    v.chosen = 9;
    expect(reload(v).objective().dest).toBe(locations[9]);
  });

  it.each([locations[9], { x: 0, z: 205 }, { x: 257, z: -202 }])(
    "calls backup into nearby water at $x, $z",
    (point) => {
      const s = start("Asha"),
        v = new Voyage(s);
      v.setDeck(-2, point);
      s.fleet = names.map((name) => ({ name, mission: null, arrives: 0, supportUntil: 0 }));
      s.fleet.forEach((_, i) => recall(s, i, 0, 1));
      navigate(v.escorts, s, 1 / 60, 8000);
      for (const ship of v.escorts) {
        expect(onLand(ship, 2)).toBe(false);
        expect(inland(ship)).toBe(true);
        expect(distance(ship, point)).toBeLessThan(40);
      }
    },
  );
});

describe("Mogadishu streets", () => {
  it("stops at parked cars and can reverse and exit", () => {
    const s = start("Asha"),
      v = new Voyage(s);
    v.setDeck(-2, { x: -18, z: 2.4 });
    v.act();
    play(v, 3, { forward: 1 });
    expect(distance(s.cars[0], s.cars[1])).toBeGreaterThan(4.2);
    expect(s.cars[0].speed).toBe(0);
    play(v, 1, { forward: -1 });
    expect(s.cars[0].z).toBeGreaterThan(-32);
    v.act();
    expect(s.player.mode).toBe("foot");
    expect(blockedByCar(s.cars, s.player)).toBe(false);
  });

  it("can reach the merchant but cannot walk through the counter", () => {
    const s = start("Asha"),
      v = new Voyage(s);
    v.setDeck(-2, { x: -10.4, z: -12 });
    v.heading = -Math.PI / 2;
    play(v, 1, { forward: 1 });
    expect(atCounter(s.player)).toBe(false);
    expect(s.player.x).toBeGreaterThan(-12);
    v.act();
    expect(v.panel).toBe("Merchant");
  });

  it("refuses a water landing and exits beside the helicopter on land", () => {
    const s = start("Sagal"),
      v = new Voyage(s);
    s.chopper = true;
    v.setDeck(-2, airfield);
    v.act();
    Object.assign(s.player, { x: 45, z: 0 });
    v.act();
    expect(s.player.mode).toBe("air");
    Object.assign(s.player, airfield);
    play(v, 0.05);
    v.act();
    expect(s.player.mode).toBe("foot");
    expect(Math.abs(local(s.air, s.player).x)).toBeGreaterThan(2);
    expect(v.actions()[0].name).toBe("Fly helicopter");
  });
});
