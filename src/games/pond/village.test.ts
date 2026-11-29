import { describe, expect, it } from "vitest";
import {
  act,
  advance,
  dawnForecast,
  DAY,
  encode,
  freightBonus,
  harvestValue,
  orderSize,
  newFarm,
  restore,
  saleRate,
} from "./farm";
import {
  BITE_AT,
  carp,
  catchDetails,
  currentRequest,
  ESCAPE_AT,
  newVillage,
  strike,
  villageBonus,
} from "./village";

describe("the fishing jetty and village", () => {
  it("judges strikes at the green and gold sections and respects relaxed play", () => {
    expect(strike(0.6, false)).toBe("miss");
    expect(strike(BITE_AT + 0.5 / 0.63, false)).toBe("catch");
    expect(strike(BITE_AT + 0.68 / 0.63, false)).toBe("perfect");
    expect(strike(ESCAPE_AT, false)).toBe("miss");
    expect(strike(ESCAPE_AT + 60, true)).toBe("catch");
    expect(strike(Number.NaN, true)).toBe("miss");
  });
  it("records only stocked species and pays once per landing", () => {
    let f = newFarm();
    const first = catchDetails(f, true);
    expect(first.species.id).toBe("grass");
    expect(first.cm).toBeGreaterThan(catchDetails(f, false).cm);
    const action = { type: "catch" as const, serial: 0, perfect: true };
    f = act(f, action);
    expect(f.village.records.grass).toEqual({ count: 1, longest: first.cm });
    expect(f.coins).toBe(65 + first.reward);
    expect(act(f, action)).toBe(f);
    f = { ...f, levels: { ...f.levels, silver: 1, bighead: 1, common: 1 } };
    for (let n = 0; n < 400; n++)
      f = act(f, { type: "catch", serial: f.village.catches, perfect: n % 4 === 0 });
    expect(carp.every((s) => f.village.records[s.id].count > 0)).toBe(true);
    expect(restore(encode(f, 0), 0).farm).toEqual(f);
  });
  it("uses a species lure only when that school lives in the pond", () => {
    const f = newFarm();
    expect(catchDetails(f, false, "bighead").species.id).toBe("grass");
    f.levels.silver = 1;
    let silver = 0;
    for (let i = 0; i < 200; i++) {
      f.village.catches = i;
      if (catchDetails(f, false, "silver").species.id === "silver") silver++;
    }
    expect(silver).toBeGreaterThan(145);
  });
  it("lets a starter pond earn all permanent landmarks through completed requests", () => {
    let f = newFarm();
    for (let n = 0; n < 6; n++) {
      expect(act(f, { type: "claim", stamp: n })).toBe(f);
      const r = currentRequest(f.village);
      for (let i = 0; i < r.target && f.village.progress < r.target; i++) {
        if (r.event === "catch") f = act(f, { type: "catch", serial: f.village.catches, perfect: false });
        if (r.event === "ship") f = act(advance(f, 12), { type: "ship" });
        if (r.event === "fullCrate") f = act(advance(f, 180), { type: "ship" });
        if (r.event === "sample") f = act(f, { type: "sample" });
        if (r.event === "feed") f = act(advance(f, 12), { type: "feed" });
      }
      expect(f.village.progress).toBe(r.target);
      const delivered = act(f, { type: "claim", stamp: n });
      expect(delivered.coins - f.coins).toBeCloseTo(r.reward);
      expect(delivered.village.stamps).toBe(n + 1);
      expect(act(delivered, { type: "claim", stamp: n })).toBe(delivered);
      f = delivered;
    }
    expect(villageBonus(f.village)).toBe(15);
    expect(saleRate(f)).toBeCloseTo(saleRate({ ...f, village: newVillage() }) * 1.15);
    const next = act({ ...f, levels: { ...f.levels, dike: 1 }, silk: 40, coins: 3000 }, { type: "fair" });
    expect(next.village).toEqual(f.village);
    expect(next.seasons).toBe(1);
  });
  it("predicts the same dawn the simulation reaches and updates after a rescue", () => {
    const farm = newFarm();
    farm.time = 129;
    expect(dawnForecast(farm)).toBeNull();
    farm.village.stamps = 1;
    expect(dawnForecast({ ...farm, time: 10 })).toBeNull();
    expect(dawnForecast(farm)).toBeCloseTo(advance(farm, DAY - 129).oxygen);
    expect(dawnForecast(act(farm, { type: "mix" }))!).toBeGreaterThan(dawnForecast(farm)!);
  });
  it("pays tea boat freight once at full load and prizes only for beating a measured record", () => {
    const f = newFarm();
    f.village.stamps = 3;
    f.harvest = orderSize(f) - 0.1;
    expect(freightBonus(f)).toBe(0);
    f.harvest += 0.1;
    expect(freightBonus(f)).toBe(8);
    expect(harvestValue(f)).toBe(56);
    const shipped = act(f, { type: "ship" });
    expect(shipped.coins - f.coins).toBe(56);
    expect(act(shipped, { type: "ship" })).toBe(shipped);
    f.village.stamps = 6;
    expect(catchDetails(f, true).recordPrize).toBe(0);
    const first = catchDetails(f, true);
    f.village.records.grass.longest = first.cm - 3;
    const improved = catchDetails(f, true);
    expect(improved.recordPrize).toBe(6);
    const landed = act(f, { type: "catch", serial: 0, perfect: true });
    expect(landed.coins - f.coins).toBe(first.reward + 6);
    expect(act(landed, { type: "catch", serial: 0, perfect: true })).toBe(landed);
    f.village.records.grass.longest = first.cm;
    expect(catchDetails(f, true).recordPrize).toBe(0);
    f.village.records.grass.longest = first.cm - 3;
    f.village.stamps = 5;
    expect(catchDetails(f, true).recordPrize).toBe(0);
  });
  it("adds the village to legacy saves and repairs a bad journal without resetting the pond", () => {
    const old = advance(act(newFarm(), { type: "buy", index: 1 }), 180);
    const packet = JSON.parse(encode(old, 8000));
    delete packet.farm.village;
    expect(restore(JSON.stringify(packet), 8000).farm).toEqual(old);
    packet.farm.village = { catches: 15, stamps: 9, records: null, progress: 0 };
    expect(restore(JSON.stringify(packet), 8000).farm).toEqual(old);
    expect(advance(old, 7200).village).toEqual(old.village);
  });
});
