import { describe, expect, it } from "vitest";
import { Ray, Vector3 } from "three";
import { aimShot, guardOffset, livingGuards } from "./aim";
import { enemy, start } from "./empire";
import { neutral, Voyage } from "./simulation";
import { ships, world } from "./world";

function sight(x = 0, y = 2.4, z = 3, dy = 0) {
  return new Ray(new Vector3(x, y, z), new Vector3(0, dy, -1).normalize());
}

function encounter() {
  const s = start("Sagal");
  Object.assign(s.player, { x: 0, z: 0, yaw: 0 });
  s.enemies = [enemy(0, -18, "rival"), enemy(0.9, -7, "rival")];
  return s;
}

describe("crosshair shooting", () => {
  it("prefers an aimed shot over a closer near miss, and the first target on a direct line", () => {
    const s = encounter();
    expect(aimShot(s, sight(), 32).target).toBe(s.enemies[0]);
    s.enemies[1].x = 0;
    expect(aimShot(s, sight(), 32).target).toBe(s.enemies[1]);
  });

  it("assists a small miss, respects camera offset and ignores rivals behind the player", () => {
    const s = encounter();
    expect(aimShot(s, sight(1.48), 32).target).toBe(s.enemies[1]);
    s.enemies[1].z = 1.2;
    expect(aimShot(s, sight(0.9), 32).target).toBe(s.enemies[0]);
    expect(aimShot(s, sight(4), 32).target).toBeUndefined();
  });

  it("traces misses up or down and never shoots through a building or beyond weapon range", () => {
    const s = encounter();
    for (const dy of [-0.5, 0.5]) {
      const miss = aimShot(s, sight(0, 2.4, 3, dy), 32);
      expect(miss.target).toBeUndefined();
      expect(Math.sign(miss.to.y - 2.4)).toBe(Math.sign(dy));
    }
    expect(aimShot(s, sight(), 5).target).toBeUndefined();
    Object.assign(s.player, { x: -33, z: -12 });
    s.enemies = [enemy(-33, -36, "rival")];
    expect(aimShot(s, sight(-33, 2.4, -10), 32).target).toBeUndefined();
  });

  it("hits the broadside of a turning ship but misses clear sky above it", () => {
    const s = start("Asha");
    const ship = s.ships[0];
    Object.assign(s.player, { x: ship.x + 11, z: ship.z + 38 });
    const ray = sight(s.player.x, 3, s.player.z + 9);
    expect(aimShot(s, ray, 68).target).toBe(ship);
    expect(aimShot(s, sight(s.player.x, 3, s.player.z + 9, 0.6), 68).target).toBeUndefined();
    ship.yaw = 0;
    expect(aimShot(s, ray, 68).target).toBeUndefined();
  });

  it("removes the guard under the crosshair and keeps the remaining guard in place", () => {
    const s = start("Asha"),
      ship = s.ships[0];
    Object.assign(ship, { yaw: 0, hp: 0 });
    const pos = guardOffset(ships[0].w, 0);
    const guard = world(ship, pos.x, pos.z);
    const v = new Voyage(s);
    v.setDeck(0, { x: guard.x, z: guard.z + 3 });
    v.sight = () => sight(guard.x, 3, guard.z + 4);
    v.step(1 / 60, { ...neutral, fire: true }, 0);
    expect(livingGuards(ship)).toBe(2);
    expect(ship.guards).toBe(1);
    expect(v.lastStrike).toBe(s.time);
    expect(aimShot(s, v.sight(), 32).target).toBeUndefined();
  });

  it("fires immediately, uses the appropriate cadence and reports the weapon for playback", () => {
    for (const rifle of [false, true]) {
      const s = encounter(),
        v = new Voyage(s);
      s.rifle = rifle;
      v.sight = () => sight();
      const shoot = () => v.step(1 / 60, { ...neutral, fire: true }, 0);
      shoot();
      expect(v.events[0]).toMatchObject({ kind: "shoot", weapon: rifle ? "rifle" : "pistol" });
      expect(s.enemies[0].hp).toBe(rifle ? 29 : 39);
      expect(s.enemies[1].hp).toBe(60);
      for (let i = 0; i < 12; i++) shoot();
      expect(v.events.filter((e) => e.kind === "shoot")).toHaveLength(rifle ? 2 : 1);
    }
  });
});
