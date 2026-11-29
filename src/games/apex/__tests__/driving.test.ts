import { describe, expect, it } from "vitest";
import { isRestartTap, keyboardSteer } from "../runtime";
import { createVehicle, stepVehicle, FIXED_STEP } from "../physics";
import {
  advanceRace,
  createRace,
  formatTime,
  loadBest,
  resetRacePosition,
  saveBest,
} from "../race";
import { getApexTrack, TRACK_LENGTH, trackPoint, locateRoad, TRACK_VERSION } from "../track";

describe("Solstice Pass racing", () => {
  it("maps A / left input to left steering and D / right input to right steering", () => {
    expect(keyboardSteer(true, false)).toBe(1);
    expect(keyboardSteer(false, true)).toBe(-1);
    expect(keyboardSteer(false, false)).toBe(0);
  });

  it("restarts only on a second R tap within 450 milliseconds", () => {
    expect(isRestartTap(null, 100)).toBe(false);
    expect(isRestartTap(100, 200)).toBe(true);
    expect(isRestartTap(100, 550)).toBe(true);
    expect(isRestartTap(100, 551)).toBe(false);
    expect(isRestartTap(100, 99)).toBe(false);
  });

  it("projects road elevation and lateral offsets consistently", () => {
    for (const progress of [0, 0.17, 0.45, 0.72, 0.99]) {
      const p = trackPoint(progress),
        road = locateRoad(p.x + p.nx * 4, p.z + p.nz * 4);
      expect(road.lateral).toBeCloseTo(4, 0);
      expect(road.y).toBeCloseTo(p.y, 0);
    }
  });
  it("accelerates, brakes, reverses and remains finite at the barrier", () => {
    const s = createVehicle();
    for (let i = 0; i < 360; i++)
      stepVehicle(
        s,
        { throttle: 1, brake: 0, steer: 0, handbrake: false },
        FIXED_STEP,
      );
    expect(s.speed).toBeGreaterThan(20);
    const speed = s.speed;
    for (let i = 0; i < 120; i++)
      stepVehicle(
        s,
        { throttle: 0, brake: 1, steer: 0, handbrake: false },
        FIXED_STEP,
      );
    expect(s.speed).toBeLessThan(speed - 10);
    for (let i = 0; i < 500; i++)
      stepVehicle(
        s,
        { throttle: 0, brake: 1, steer: 0, handbrake: false },
        FIXED_STEP,
      );
    expect(s.speed).toBeLessThan(0);
    expect(Number.isFinite(s.heading)).toBe(true);
    for (let i = 0; i < 1800; i++)
      stepVehicle(
        s,
        { throttle: 1, brake: 0, steer: 1, handbrake: false },
        FIXED_STEP,
      );
    expect(Number.isFinite(s.x)).toBe(true);
    expect(locateRoad(s.x, s.z).distance).toBeLessThan(7.3);
  });
  it("keyboard steering builds progressively instead of snapping heading", () => {
    const s = createVehicle();
    s.speed = 20;
    s.vz = 20;
    s.heading = 0;
    const initial = s.heading;
    stepVehicle(
      s,
      { throttle: 0.5, brake: 0, steer: 1, handbrake: false },
      FIXED_STEP,
    );
    expect(s.heading - initial).toBeGreaterThan(0);
    expect(s.heading - initial).toBeLessThan(0.01);
    expect(s.steering).toBeLessThan(0.05);
  });
  it("turns decisively while retaining stable forward grip", () => {
    const s = createVehicle();
    for (let i = 0; i < 480; i += 1)
      stepVehicle(
        s,
        { throttle: 1, brake: 0, steer: 0.78, handbrake: false },
        FIXED_STEP,
      );
    expect(Math.abs(s.heading)).toBeGreaterThan(0.65);
    expect(s.slip).toBeLessThan(0.35);
  });
  it("cannot finish by reversing over the line, teleporting or skipping sectors", () => {
    const r = createRace();
    advanceRace(r, 0.999, 0, 1, -10);
    expect(r.checkpoint).toBe(0);
    advanceRace(r, 0.5, 0, 1, 30);
    expect(r.finished).toBe(false);
    expect(r.checkpoint).toBe(0);
  });
  it("completes exactly one forward circuit after eight sectors", () => {
    const r = createRace();
    for (let i = 1; i <= 1001; i++) advanceRace(r, (i / 1000) % 1, 0, 0.1, 30);
    expect(r.finished).toBe(true);
    expect(r.checkpoint).toBe(8);
    expect(r.splits).toHaveLength(8);
    expect(r.distance).toBeGreaterThanOrEqual(TRACK_LENGTH);
    const time = r.time;
    advanceRace(r, 0.01, 0, 1, 30);
    expect(r.time).toBe(time);
  });
  it("recovery returns to the last completed sector and adds a penalty", () => {
    const r = createRace();
    for (let i = 1; i <= 160; i++) advanceRace(r, i / 1000, 0, 0.1, 30);
    const time = r.time;
    expect(resetRacePosition(r)).toBe(0.125);
    expect(r.time).toBeCloseTo(time + 3);
    expect(r.resets).toBe(1);
    expect(r.distance).toBeCloseTo(TRACK_LENGTH / 8);
  });
  it("keeps the fastest car's ghost and rejects corrupted legacy ghosts", () => {
    localStorage.clear();
    localStorage.setItem(`apex:${TRACK_VERSION}:normal:ridge-rs`, JSON.stringify({ time: 92, frames: [] }));
    localStorage.setItem(`apex:${TRACK_VERSION}:normal:vento-gt`, JSON.stringify({
      time: 80, frames: [[1, 0, 0, 0, 0], [0, 0, 0, 0, 0]],
    }));
    expect(loadBest()).toMatchObject({ time: 92, carId: "ridge-rs" });
    expect(saveBest({ time: 100, frames: [], carId: "solstice-gt" })).toBe(true);
    expect(loadBest()).toMatchObject({ time: 92, carId: "ridge-rs" });
    expect(
      saveBest({
        time: 90,
        carId: "vento-gt",
        frames: [
          [0, 0, 28, 0, 0],
          [1, 0, 28, 10, 0],
        ],
      }),
    ).toBe(true);
    expect(loadBest()).toMatchObject({ time: 90, carId: "vento-gt" });
  });
  it("formats race time across minute boundaries", () => {
    expect(formatTime(61.234)).toBe("1:01.234");
    expect(formatTime(Infinity)).toBe("—:——.———");
  });
});

describe("Whitecap Summit and Breakwater Coast", () => {
  it.each(["whitecap", "breakwater"] as const)("uses the %s route for laps, recovery and driveable obstacles", (id) => {
    const track = getApexTrack(id);
    const r = createRace(track.length);
    for (let i = 1; i <= 1401; i += 1) advanceRace(r, (i / 1400) % 1, 0, FIXED_STEP, 30);
    expect(r.splits).toHaveLength(8);
    expect(r.distance).toBeCloseTo(track.length, 3);
    expect(track.mapPoints).not.toBe(getApexTrack("solstice").mapPoints);
    expect(createVehicle(0, track).y).not.toBe(createVehicle().y);

    const obstacle = track.obstacles[0];
    const approach = obstacle.progress - 5 / track.length;
    const drive = (lateral: number) => {
      const vehicle = createVehicle(approach, track);
      const p = vehicle.road;
      vehicle.x += p.nx * lateral;
      vehicle.z += p.nz * lateral;
      vehicle.road = locateRoad(vehicle.x, vehicle.z, p.index, track);
      vehicle.vx = Math.sin(p.heading) * 15;
      vehicle.vz = Math.cos(p.heading) * 15;
      let impact = 0;
      for (let i = 0; i < 70; i += 1) {
        stepVehicle(vehicle, { throttle: 0.45, brake: 0, steer: 0, handbrake: false }, FIXED_STEP);
        impact = Math.max(impact, vehicle.impact);
      }
      return { vehicle, impact };
    };
    expect(drive(obstacle.lateral).impact).toBeGreaterThan(0.4);
    const clearPath = drive(-Math.sign(obstacle.lateral) * 3.5);
    expect(clearPath.impact).toBe(0);
    expect(clearPath.vehicle.road.progress).toBeGreaterThan(obstacle.progress);
  });

  it("keeps the original best and two new ghosts in separate storage", () => {
    localStorage.clear();
    saveBest({ time: 132, frames: [] });
    saveBest({ time: 122, frames: [] }, getApexTrack("whitecap").version);
    expect(loadBest()?.time).toBe(132);
    expect(loadBest(getApexTrack("whitecap").version)?.time).toBe(122);
    expect(loadBest(getApexTrack("breakwater").version)).toBeNull();
  });
});
