import { describe, expect, it } from "vitest";
import { start } from "./empire";
import { Motion, RunningPose, shin, thigh, sole } from "./motion";
import { neutral, Voyage } from "./simulation";
import { distance } from "./world";

const dt = 1 / 60;

function captain() {
  const s = start("Sagal");
  s.enemies = [];
  const v = new Voyage(s);
  v.setDeck(-2, { x: -17, z: 0 });
  v.heading = 0;
  return v;
}

describe("running", () => {
  it.each([1.5, 4.8, 8.064])(
    "plants the boot during contact and recovers without locking at %s m/s",
    (speed) => {
      const motion = new Motion(),
        pose = new RunningPose();
      motion.weight = 1;
      let previous = 0,
        high = 0,
        flat = 0;
      for (let i = 0; i < 120; i++) {
        motion.advance(dt, 0, -speed * dt, 0);
        pose.sample(motion, 0, false);
        const l = pose.legs[0];
        const foot = pose.pelvis - thigh * Math.cos(l.hip) - shin * Math.cos(l.hip + l.knee);
        expect(foot).toBeCloseTo(l.height, 5);
        expect(foot).toBeGreaterThanOrEqual(sole - 0.001);
        if (i) expect(Math.abs(l.knee - previous)).toBeLessThan(0.55);
        previous = l.knee;
        high = Math.max(high, foot);
        if (Math.abs(l.pitch) < 0.0001 && foot < sole + 0.001) flat++;
      }
      expect(flat).toBeGreaterThan(0);
      expect(high).toBeGreaterThan(speed > 4 ? 0.34 : 0.15);
    },
  );

  it("preserves the stride at different render cadences and keeps the planted foot stationary", () => {
    const phases = [30, 60, 120].map((hz) => {
      const m = new Motion();
      for (let i = 0; i < hz; i++) m.advance(1 / hz, 0, -4.8 / hz, 0);
      return m.phase;
    });
    expect(phases[0]).toBeCloseTo(phases[1], 6);
    expect(phases[2]).toBeCloseTo(phases[1], 6);
    const m = new Motion(),
      pose = new RunningPose();
    // Check the stance portion at a steady running speed.
    m.weight = 1;
    m.speed = 4.8;
    m.advance(dt, 0, -4.8 * dt, 0);
    pose.sample(m, 0, false);
    const first = pose.legs[0].forward;
    m.advance(dt, 0, -4.8 * dt, 0);
    pose.sample(m, 0, false);
    expect(first - pose.legs[0].forward).toBeCloseTo(4.8 * dt, 5);
  });

  it("stops cycling and playing footsteps when movement is blocked", () => {
    const v = captain();
    v.heading = -Math.PI / 2;
    v.setDeck(-2, { x: -10.5, z: -12 });
    for (let i = 0; i < 60; i++) v.step(dt, { ...neutral, forward: 1, run: true }, 0);
    v.events.length = 0;
    for (let i = 0; i < 30; i++) v.step(dt, { ...neutral, forward: 1, run: true }, 0);
    expect(v.motion.weight).toBe(0);
    expect(v.events.some((e) => e.kind === "step")).toBe(false);
  });

  it("keeps the legs in the direction of travel when strafing and backing up", () => {
    const m = new Motion(),
      pose = new RunningPose();
    m.weight = 1;
    m.speed = 4.8;
    pose.sample(m, 0, false, Math.PI / 2);
    expect(pose.legs[0].roll).toBeGreaterThan(0);
    expect(pose.legs[1].roll).toBeLessThan(0);
    pose.sample(m, 0, false, Math.PI);
    expect(pose.legs[0].forward).toBeLessThan(0);
  });
});

describe("jumping", () => {
  it.each([false, true])("tucks in flight, then compresses and recovers on landing (running %s)", (run) => {
    const v = captain(),
      pose = new RunningPose(),
      controls = { ...neutral, forward: run ? 1 : 0, run };
    for (let i = 0; i < 18; i++) v.step(dt, controls, 0);
    v.events.length = 0;
    const phase = v.motion.phase;
    for (let i = 0; i < 24; i++) v.step(dt, { ...controls, jump: i === 0 }, 0);
    expect(v.motion.phase).toBe(phase);
    expect(v.motion.airborne).toBe(true);
    expect(v.events.map((e) => e.kind)).toEqual(["jump"]);
    pose.sample(v.motion, v.jumpSpeed, false);
    expect(pose.legs[v.motion.lead].height).toBeGreaterThan(0.36);
    if (run) expect(pose.legs[1 - v.motion.lead].forward).toBeLessThan(-0.3);
    else expect(pose.armLift).toBeGreaterThan(0.7);
    let maxDrop = 0;
    for (let i = 0; i < 24; i++) {
      const y = v.s.player.y;
      v.step(dt, neutral, 0);
      maxDrop = Math.max(maxDrop, y - v.s.player.y);
    }
    expect(maxDrop).toBeLessThan(0.12);
    expect(v.events.map((e) => e.kind)).toEqual(["jump", "step"]);
    expect(v.motion.airborne).toBe(false);
    for (let i = 0; i < 5; i++) v.step(dt, neutral, 0);
    pose.sample(v.motion, 0, false);
    expect(pose.pelvis).toBeLessThan(0.8);
    for (let i = 0; i < 20; i++) v.step(dt, neutral, 0);
    pose.sample(v.motion, 0, false);
    expect(pose.pelvis).toBeGreaterThan(0.86);
  });

  it("excludes a moving freighter's momentum and lands on it repeatedly", () => {
    const v = captain(),
      ship = v.s.ships[0];
    ship.guards = 0;
    v.setDeck(0, ship);
    const from = { x: ship.x, z: ship.z };
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 65; j++) v.step(dt, { ...neutral, jump: j === 8 }, 0);
      expect(v.s.player.deck).toBe(0);
      expect(v.motion.weight).toBe(0);
    }
    expect(distance(from, ship)).toBeGreaterThan(1);
    expect(v.events.filter((e) => e.kind === "step")).toHaveLength(3);
  });
});

describe("swimming", () => {
  it("treads in place, swims in the direction of travel and stops stroking against a hull", () => {
    const v = captain(),
      p = v.s.player;
    const b = v.s.boat;
    Object.assign(p, { mode: "swim", x: b.x + 4, z: b.z });
    v.heading = 0;
    v.step(dt, neutral, 0);
    expect(v.swimming.effort).toBe(0);
    for (let i = 0; i < 26; i++) v.step(dt, { ...neutral, side: -1 }, 0);
    expect(v.swimming.effort).toBeGreaterThan(0.95);
    expect(v.swimming.yaw).toBeCloseTo(-Math.PI / 2);
    for (let i = 0; i < 72; i++) v.step(dt, { ...neutral, side: -1 }, 0);
    expect(v.swimming.effort).toBe(0);
    expect(v.events).toEqual([]);
  });

  it("allows aimed fire in water and returns to a full stroke on release", () => {
    const v = captain(),
      p = v.s.player;
    Object.assign(p, { mode: "swim", x: 14, z: 7 });
    const forward = { ...neutral, forward: 1 };
    v.step(dt, { ...forward, fire: true }, 0);
    expect(v.events).toEqual([]);
    for (let i = 0; i < 30; i++) v.step(dt, { ...forward, aim: true }, 0);
    expect(v.aiming).toBe(true);
    expect(v.swimming.effort).toBe(0);
    expect(v.events).toEqual([]);
    v.step(dt, { ...forward, aim: true, fire: true }, 0);
    expect(v.events.map((e) => e.kind)).toEqual(["shoot"]);
    const reload = new Voyage(v.checkpoint());
    expect(reload.aiming).toBe(false);
    for (let i = 0; i < 30; i++) v.step(dt, forward, 0);
    expect(v.aiming).toBe(false);
    expect(v.swimming.effort).toBeGreaterThan(0.98);
  });
});
