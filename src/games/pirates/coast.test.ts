import { describe, expect, it } from "vitest";
import { radarMark, radarRange } from "./navigation";
import { attitude, seaHeight } from "./swell";
import { distance, bearing, playerStart, startBoat } from "./world";
import { Fidelity } from "./quality";
import { deckHeight } from "./simulation";

describe("adaptive detail", () => {
  it("holds a stable 30 Hz cap but drops a tier for repeated missed frames", () => {
    const q = new Fidelity("Auto", false);
    for (let i = 0; i < 154; i++) q.sample(1000 / 30);
    expect(q.tier).toBe(2);
    for (let i = 0; i < 52; i++) q.sample(i % 2 ? 50 : 16.7);
    expect(q.tier).toBe(1);
  });
  it("tolerates isolated stalls on a capped display and recovers after heavy load", () => {
    const q = new Fidelity("Auto", false);
    for (let i = 0; i < 40; i++) q.sample(40);
    expect(q.tier).toBe(1);
    for (let i = 0; i < 300; i++) q.sample(i % 60 ? 1000 / 30 : 140);
    expect(q.tier).toBe(2);
  });
  it("restores the touch preset at a stable 30 Hz without enabling the mirror", () => {
    const q = new Fidelity("Auto", true);
    for (let i = 0; i < 40; i++) q.sample(40);
    expect(q.tier).toBe(0);
    for (let i = 0; i < 600; i++) q.sample(1000 / 30);
    expect(q.tier).toBe(1);
  });
  it("reacts to halved throughput on a faster display", () => {
    const q = new Fidelity("Auto", false);
    for (let i = 0; i < 97; i++) q.sample(1000 / 60);
    for (let i = 0; i < 50; i++) q.sample(1000 / 30);
    expect(q.tier).toBe(1);
  });
});
describe("coastal swell", () => {
  it("protects the landing, moves a swimmer and floats the skiff on the same wave", () => {
    let offshore = 0;
    for (let t = 0; t < 38; t += 0.38) {
      const y = seaHeight(startBoat.x, startBoat.z, t);
      expect(Math.abs(y)).toBeLessThan(0.26);
      expect(deckHeight(startBoat, -1, t)).toBeCloseTo(0.9 + 0.9 * y);
      offshore = Math.max(offshore, Math.abs(seaHeight(96, -20, t)));
    }
    expect(offshore).toBeGreaterThan(0.6);
  });
  it("reverses pitch and roll when the boat is turned around without changing the water level", () => {
    const pose = { x: 75, z: -20, yaw: 1.4 };
    const a = attitude(pose, 9.75, 8, 3.8);
    const b = attitude({ ...pose, yaw: pose.yaw + Math.PI }, 9.75, 8, 3.8);
    expect(a.roll).toBeCloseTo(-b.roll);
    expect(a.pitch).toBeCloseTo(-b.pitch);
    expect(Math.abs(a.roll)).toBeLessThanOrEqual(0.13);
    expect(Math.abs(a.pitch)).toBeLessThanOrEqual(0.095);
  });
});
describe("navigation display", () => {
  const p = { x: 4, z: 5 };
  it("widens when driving and shows more of the coast at speed", () => {
    expect(radarRange("foot", 0)).toBeLessThan(radarRange("car", 0));
    expect(radarRange("helm", -12)).toBe(radarRange("helm", 12));
    expect(radarRange("helm", 0)).toBeLessThan(radarRange("helm", 12));
    expect(radarRange("helm", 16)).toBeLessThan(radarRange("air", 0));
  });
  it("clamps distant destinations inside the compass with their bearing and distance intact", () => {
    const goal = { x: 157, z: -73 },
      pin = radarMark(p, goal, 45);
    expect(pin.outside).toBe(true);
    expect(pin.meters).toBeCloseTo(distance(p, goal));
    expect(distance(pin, p)).toBeLessThan(45);
    expect(bearing(p, pin)).toBeCloseTo(bearing(p, goal));
  });
  it("leaves normal targets in place and avoids division by zero at arrival", () => {
    expect(radarMark(p, p, 45)).toMatchObject({ ...p, outside: false, meters: 0 });
    expect(radarMark(p, { x: 12, z: 26 }, 45)).toMatchObject({ x: 12, z: 26, outside: false });
  });
  it("keeps the skiff pin clear of the player arrow at spawn without changing the bearing or distance", () => {
    const range = radarRange("foot", 0);
    const pin = radarMark(playerStart, startBoat, range);
    // The radius-100 dial needs 12 units for the arrow and 12 for the outlined pin.
    expect((100 * distance(pin, playerStart)) / range).toBeGreaterThan(24);
    expect(pin.outside).toBe(false);
    expect(pin.meters).toBeCloseTo(distance(playerStart, startBoat));
    expect(bearing(playerStart, pin)).toBeCloseTo(bearing(playerStart, startBoat));
  });
});
