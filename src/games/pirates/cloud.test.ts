/// <reference types="node" />
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { selectProfile, profileKey, writeProfileText } from "../../engine/profileStorage";
import { createSaveSync, importGuestFlag } from "../../engine/cloud/sync";
import { entryFor } from "../../engine/cloud/entries";
import { PIRATES_KEY, PIRATES_GRAPHICS } from "./keys";
import { start, dispatch, recall, sell, buy } from "./empire";
import { locations } from "./world";
import { SaveSlot, decode } from "./storage";

// Run the real Supabase client and sync protocol against an in-memory REST
// table. No test credentials, authentication redirects or live account writes.
interface Row {
  user_id: string;
  save_key: string;
  revision: string;
  payload: string;
  digest: string;
  updated_at: string;
}
const accounts = new Map<string, Row>();
const client = createClient("https://example.invalid", "local-test", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const match = (field: string) => url.searchParams.get(field)?.replace(/^eq\./, "");
      const selected = [...accounts.values()].filter(
        (row) =>
          row.user_id === match("user_id") &&
          (!match("revision") || row.revision === match("revision")) &&
          (!match("save_key") || match("save_key")!.startsWith("in.") || row.save_key === match("save_key")),
      );
      if (init?.method === "POST" || init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as Row;
        const key = body.user_id + "/" + body.save_key;
        if (init.method === "POST" && accounts.has(key)) return new Response("duplicate", { status: 409 });
        if (init.method === "PATCH" && !selected.length) return Response.json([]);
        accounts.set(key, body);
        if (init.method === "POST") return new Response(null, { status: 201 });
        return Response.json(new Headers(init.headers).get("accept")?.includes("object") ? body : [body]);
      }
      return Response.json(selected);
    },
  },
});
const owner = "pirate-account";
const current = () => new SaveSlot().current();
let sync: ReturnType<typeof createSaveSync> | undefined;
const open = (restore = true) => {
  sync?.stop();
  selectProfile(owner);
  sync = createSaveSync(client, owner, {
    alive: () => true,
    canRestore: () => restore,
    onRestore: () => {},
    onStatus: () => {},
  });
  return sync;
};
beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
});
afterEach(() => {
  sync?.stop();
  accounts.clear();
  selectProfile(undefined);
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("pirate cloud snapshots", () => {
  it("honors the device copy choice, never imports quality and preserves later guest progress", async () => {
    const guest = start("Guest");
    new SaveSlot().save(guest);
    expect(entryFor(PIRATES_GRAPHICS, owner)).toBeUndefined();
    await open().sync();
    expect(current()).toBeNull();
    sessionStorage.setItem(importGuestFlag, "yes");
    await open().sync();
    expect(current()?.name).toBe("Guest");
    const raw = JSON.stringify(start("Second guest"));
    localStorage.setItem(PIRATES_KEY, raw);
    sessionStorage.setItem(importGuestFlag, "yes");
    const active = open();
    await active.sync();
    expect(current()?.id).toBe(guest.id);
    await active.restoreBackup(raw, "pirates");
    expect(current()?.name).toBe("Second guest");
    expect((await active.backups("pirates")).map((b) => decode(b.raw)?.id)).toContain(guest.id);
    selectProfile("someone-else");
    expect(current()).toBeNull();
  });
  it("reconnects after a sale and one completed mission, then restores exactly 10,800 on another device", async () => {
    const active = open(),
      s = start("Nimco");
    s.job = 2;
    s.bank = 1100;
    buy(s, "fleet");
    dispatch(s, 0, 3, 0);
    const slot = new SaveSlot();
    slot.save(s);
    await active.sync();
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    s.player.cargo = [0];
    Object.assign(s.player, { x: locations[1].x, z: locations[1].z });
    expect(sell(s, 1)).toBe(true);
    slot.resume(s, 3600001);
    await active.sync();
    expect(current()?.bank).toBe(10800);
    online.mockRestore();
    await active.sync();
    active.stop();
    localStorage.clear();
    await open().sync();
    const copy = current()!;
    expect(copy.player.cargo).toEqual([]);
    expect(copy.fleet[0].mission).toBeNull();
    new SaveSlot().resume(copy, 7200000);
    expect(copy.bank).toBe(10800);
  });
  it("keeps both sides of an independent recall and payout without applying a remote battle state", async () => {
    const active = open(),
      s = start("Farah");
    s.bank = 1100;
    buy(s, "fleet");
    dispatch(s, 0, 3, 0);
    const slot = new SaveSlot();
    slot.save(s);
    await active.sync();
    const original = slot.last!;
    const previous = Object.entries(localStorage);
    slot.resume(s, 3600000);
    await active.sync();
    active.stop();
    localStorage.clear();
    for (const [k, v] of previous) localStorage.setItem(k, v);
    const battle = open(false);
    await battle.sync();
    expect(current()?.fleet[0].mission).toBeTruthy();
    const second = decode(original)!;
    recall(second, 0, 1, 3500000);
    writeProfileText(PIRATES_KEY, JSON.stringify(second));
    await battle.sync();
    const launcher = open();
    const versions = await launcher.backups("pirates");
    expect(versions).toHaveLength(1);
    expect(decode(versions[0].raw)?.bank).toBe(10000);
    expect(current()?.bank).toBe(0);
    await launcher.restoreBackup(versions[0].raw, "pirates");
    expect(current()?.bank).toBe(10000);
    expect(localStorage.getItem(profileKey(PIRATES_KEY, owner))).toBe(versions[0].raw);
  });
});
