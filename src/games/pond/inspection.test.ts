import { describe, expect, it } from "vitest";
import * as T from "three";
import { act, encode, freightBonus, harvestValue, newFarm, restore, saleRate } from "./farm";
import { buildingLevel, buildingPrice } from "./buildings";
import { catchDetails } from "./village";
import { pickFarm } from "./picking";

describe("on-farm upgrades", () => {
  it("charges the displayed level once, enforces locks and caps, and upgrades older farms in place", () => {
    const f = { ...newFarm(), coins: 5000 };
    const old = JSON.parse(encode(f, 0));
    delete old.farm.buildingLevels;
    expect(restore(JSON.stringify(old), 0).farm).toEqual(f);
    const stock = { type: "buy", index: 0, level: 1 } as const;
    const stocked = act(f, stock);
    expect(stocked.levels.grass).toBe(2);
    expect(act(stocked, stock)).toBe(stocked);
    const buy = { type: "improve", id: "market", level: 1 } as const;
    expect(act({ ...f, coins: 0 }, buy).buildingLevels).toEqual({});
    expect(act(f, { ...buy, id: "boat" })).toBe(f);
    const next = act(f, buy);
    expect(next.coins).toBe(f.coins - buildingPrice(f, "market"));
    expect(act(next, buy)).toBe(next);
    const max = act(next, { ...buy, level: 2 });
    expect(buildingLevel(max, "market")).toBe(3);
    expect(act(max, { ...buy, level: 3 })).toBe(max);
    expect(restore(encode(max, 0), 0).farm).toEqual(max);
  });
  it("applies the upgrade described for each map building", () => {
    const farm = { ...newFarm(), coins: 5000, harvest: 32, fed: 5, oxygen: 85 };
    farm.village.stamps = 6;
    const improve = (id: keyof typeof farm.buildingLevels) => act(farm, { type: "improve", id, level: 1 });
    expect(saleRate(improve("farmhouse"))).toBeGreaterThan(saleRate(farm));
    expect(harvestValue(improve("market")) - harvestValue(farm)).toBe(3);
    expect(catchDetails(improve("jetty"), false).reward - catchDetails(farm, false).reward).toBe(5);
    expect(act({ ...improve("lantern"), oxygen: 20 }, { type: "mix" }).oxygen).toBe(47);
    expect(freightBonus(improve("boat"))).toBe(11);
    farm.village.records.grass.longest = 1;
    expect(catchDetails(improve("pavilion"), true).recordPrize).toBe((catchDetails(farm, true).cm - 1) * 3);
  });
  it("tracks a swimming fish after its instance moves and picks only active stock", () => {
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 30);
    camera.position.z = 10;
    camera.updateMatrixWorld();
    const shape = new T.BoxGeometry(0.4, 0.2, 0.2),
      material = new T.MeshStandardMaterial();
    const body = new T.InstancedMesh(shape, material, 2),
      tail = new T.InstancedMesh(shape, material, 2);
    body.count = 1;
    tail.count = 0;
    const water = new T.Mesh(new T.PlaneGeometry(4, 4), material);
    scene.add(water, body, tail);
    scene.updateMatrixWorld();
    const schools = [{ id: "silver" as const, body, tail }];
    const pick = (x: number) => pickFarm(scene, camera, schools, water, x, 0.5, 500, 500, false);
    body.setMatrixAt(0, new T.Matrix4().makeTranslation(-1, 0, 1));
    expect(pick(0.25)).toMatchObject({ id: "silver", instance: 0 });
    body.setMatrixAt(0, new T.Matrix4().makeTranslation(1, 0, 1));
    expect(pick(0.25)).toBe("water");
    expect(pick(0.75)).toMatchObject({ id: "silver", instance: 0 });
    body.count = 0;
    expect(pick(0.75)).toBe("water");
    water.geometry.dispose();
    shape.dispose();
    material.dispose();
    body.dispose();
    tail.dispose();
  });
  it("selects the visible building in front of the water and ignores hidden or covered targets", () => {
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 30);
    camera.position.z = 10;
    camera.updateMatrixWorld();
    const g = new T.BoxGeometry(),
      material = new T.MeshBasicMaterial();
    const water = new T.Mesh(g, material),
      room = new T.Mesh(g, material),
      roof = new T.Mesh(g, material);
    room.position.z = 2;
    room.userData.farmObject = "ducks";
    roof.position.z = 4;
    roof.visible = false;
    scene.add(water, room, roof);
    scene.updateMatrixWorld();
    const pick = () => pickFarm(scene, camera, [], water, 0.5, 0.5, 500, 500, false);
    expect(pick()).toMatchObject({ id: "ducks" });
    roof.visible = true;
    expect(pick()).toBeNull();
    roof.visible = room.visible = false;
    expect(pick()).toBe("water");
    g.dispose();
    material.dispose();
  });
});
