import { PIRATES_KEY } from "../../games/pirates/keys";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SAVE_KEY as POND_KEY } from "../../games/pond/farm";
import { profileKey, onProfileWrite, writeProfileText } from "../profileStorage";
import { PROGRESS_KEY } from "../storage";
import { digest, pack, unpack } from "./codec";
import { entryFor, localKeys } from "./entries";
import { combineSave } from "./merge";

const table = "chudgames_saves";
const metadata = "save_key, revision, digest, updated_at";
export const importGuestFlag = "chudgames.import-device-saves";
interface Revision { save_key: string; revision: string; digest: string; updated_at: string }
interface Baseline { revision: string; digest: string; progress?: string }
export type SyncStatus = "syncing" | "saved" | "offline" | "retry";
export interface SaveBackup { raw: string; at: string; key: string }

export function createSaveSync(
  client: SupabaseClient, userId: string,
  options: { alive: () => boolean; canRestore: () => boolean; onRestore: () => void; onStatus: (status: SyncStatus) => void },
) {
  const dirty = new Set<string>();
  let refresh = true;
  let running: Promise<void> | null = null;
  let timeout: number | undefined;
  let stopped = false;
  let restored = false;
  const alive = () => !stopped && options.alive();
  const getMetaKey = (key: string) => profileKey(`sync/${key}`, userId);
  const importPendingKey = getMetaKey("import-pending");
  const readBaseline = (key: string): Baseline | undefined => {
    const raw = localStorage.getItem(getMetaKey(key));
    return raw ? JSON.parse(raw) as Baseline : undefined;
  };
  function acknowledge(key: string, row: Revision, raw: string) {
    const baseline: Baseline = { revision: row.revision, digest: row.digest };
    if (key === PROGRESS_KEY) baseline.progress = raw;
    localStorage.setItem(getMetaKey(key), JSON.stringify(baseline));
    localStorage.removeItem(getMetaKey(`sent/${key}`));
  }

  async function list(keys?: string[]) {
    const rows = new Map<string, Revision>();
    for (let offset = 0; ; offset += 250) {
      let query = client.from(table).select(metadata).eq("user_id", userId);
      if (keys) query = query.in("save_key", keys);
      const { data, error } = await query.order("save_key").range(offset, offset + 249);
      if (error) throw error;
      for (const row of data) rows.set(row.save_key, row);
      if (data.length < 250) return rows;
    }
  }

  async function fetchRaw(row: Revision): Promise<string> {
    const { data, error } = await client.from(table).select("payload")
      .eq("user_id", userId).eq("save_key", row.save_key).eq("revision", row.revision).maybeSingle();
    if (error || !data) throw error ?? new Error("Save changed on another device.");
    const raw = await unpack(data.payload);
    if (await digest(raw) !== row.digest) throw new Error("Cloud save checksum mismatch.");
    return raw;
  }

  async function upload(key: string, raw: string, hash: string, previous?: Revision) {
    const payload = await pack(raw);
    if (!alive()) throw new Error("Account changed.");
    const row = { save_key: key, user_id: userId, revision: crypto.randomUUID(), digest: hash, payload, updated_at: new Date().toISOString() };
    if (key === PROGRESS_KEY) localStorage.setItem(getMetaKey(`sent/${key}`), row.revision);
    if (!previous) {
      const { error } = await client.from(table).insert(row);
      if (error) throw error;
    } else {
      const { data, error } = await client.from(table).update(row).eq("user_id", userId)
        .eq("save_key", key).eq("revision", previous.revision).select("revision").maybeSingle();
      if (error || !data) throw error ?? new Error("Save changed on another device.");
    }
    return row;
  }

  async function preserveConflict(key: string, remote: string, revision: string) {
    let copy: string;
    if (key.startsWith("world/")) {
      copy = `world/cloud-${revision}`;
      const world = JSON.parse(remote);
      world.info.name = `${world.info.name} (other device)`;
      remote = JSON.stringify(world);
    } else if (key.startsWith("legacy/")) {
      const mode = key.slice("legacy/".length).split(":")[0];
      copy = `legacy/${mode}:Recovered ${revision.slice(0, 8)}`;
    } else if (key === PIRATES_KEY) {
      copy = `backup/pirates/${revision}`;
    } else if (key === POND_KEY) {
      copy = `backup/pond/${revision}`;
    } else {
      return;
    }
    // The id derives from the server revision so multiple retries preserve just one copy.
    const existing = (await list([copy])).get(copy);
    if (!existing) await upload(copy, remote, await digest(remote));
    if (options.canRestore()) {
      const target = entryFor(copy, userId);
      if (target && !await target.read()) {
        await target.write(remote);
        restored = true;
      }
    }
  }

  async function syncOne(key: string, row: Revision | undefined, guest: boolean) {
    const entry = entryFor(key, userId);
    if (!entry || !alive()) return;
    const local = await entry.read();
    const imported = guest ? await entryFor(key, undefined)?.read() : null;
    let baseline = readBaseline(key);
    if (key === PROGRESS_KEY && row && row.revision !== baseline?.revision
      && localStorage.getItem(getMetaKey(`sent/${key}`)) === row.revision) {
      const accepted = await fetchRaw(row);
      acknowledge(key, row, accepted);
      baseline = readBaseline(key);
    }
    let candidate = local ?? imported ?? null;
    if (local && imported && local !== imported) {
      if (key === PROGRESS_KEY || key.startsWith("apex:best:")) candidate = combineSave(key, imported, local);
      else if (key.startsWith("world/") || key.startsWith("legacy/") || key === POND_KEY || key === PIRATES_KEY) {
        const fingerprint = await digest(imported);
        // Map the hash to a stable UUID shape for device imports as well as remote revisions.
        const label = fingerprint.slice(0, 32).replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5");
        await preserveConflict(key, imported, label);
      }
    }
    const localHash = candidate === null ? undefined : await digest(candidate);
    if (!alive()) return;
    const matchingProgressFromAnotherDevice = key === PROGRESS_KEY && row && baseline
      && baseline.revision !== row.revision && baseline.digest !== localHash
      && localStorage.getItem(getMetaKey(`sent/${key}`)) !== row.revision;
    if (row?.digest === localHash && row && candidate !== null && !matchingProgressFromAnotherDevice) {
      if (candidate !== local) {
        if (!options.canRestore()) return;
        await entry.write(candidate);
        restored = true;
      }
      acknowledge(key, row, candidate);
      return;
    }
    if (row && (!candidate || localHash === baseline?.digest)) {
      if (!options.canRestore() || row.revision === baseline?.revision) return;
      const remote = await fetchRaw(row);
      if (!alive() || !options.canRestore() || await entry.read() !== local) return;
      await entry.write(remote);
      acknowledge(key, row, remote);
      restored = true;
      return;
    }
    if (candidate === null || !localHash) return;
    if (row && row.revision !== baseline?.revision) {
      const remote = await fetchRaw(row);
      // Preserve each changed world when two devices save the same slot independently.
      if (key.startsWith("world/") || key.startsWith("legacy/") || key === POND_KEY || key === PIRATES_KEY) {
        await preserveConflict(key, remote, row.revision);
      } else if (guest && local === null && key !== PROGRESS_KEY && !key.startsWith("apex:best:")) {
        candidate = remote;
      } else {
        candidate = combineSave(key, candidate, remote, baseline?.progress);
      }
      if (!alive()) return;
      if (candidate !== local && !options.canRestore()) {
        dirty.add(key);
        return;
      }
      if (candidate !== local) {
        if (await entry.read() !== local) {
          dirty.add(key);
          return;
        }
        await entry.write(candidate);
        restored = true;
      }
      acknowledge(key, row, remote);
      const mergedHash = await digest(candidate);
      if (mergedHash === row.digest) return;
      const next = await upload(key, candidate, mergedHash, row);
      acknowledge(key, next, candidate);
      return;
    }
    if (candidate !== local) {
      if (!options.canRestore()) return;
      await entry.write(candidate);
      restored = true;
    }
    const next = await upload(key, candidate, localHash, row);
    acknowledge(key, next, candidate);
  }

  async function pass() {
    if (!alive()) return;
    if (!navigator.onLine) {
      options.onStatus("offline");
      return;
    }
    const full = refresh;
    refresh = false;
    const keys = new Set(dirty);
    dirty.clear();
    const importedKey = profileKey("sync/imported", userId);
    const guest = full && options.canRestore() && localStorage.getItem(importPendingKey) === "yes"
      && !localStorage.getItem(importedKey);
    options.onStatus("syncing");
    try {
      if (full) for (const key of await localKeys(userId)) keys.add(key);
      if (guest) for (const key of await localKeys(undefined)) keys.add(key);
      const remote = await list(full ? undefined : [...keys]);
      if (full) for (const key of remote.keys()) keys.add(key);
      let failure = false;
      for (const key of keys) {
        if (!alive()) return;
        try {
          await syncOne(key, remote.get(key), guest);
        } catch {
          dirty.add(key);
          failure = true;
        }
      }
      if (guest && !failure && options.canRestore()) {
        localStorage.setItem(importedKey, "yes");
        localStorage.removeItem(importPendingKey);
      }
      if (guest && failure) refresh = true;
      options.onStatus(failure || dirty.size ? "retry" : "saved");
    } catch {
      for (const key of keys) dirty.add(key);
      refresh ||= full;
      if (alive()) options.onStatus(navigator.onLine ? "retry" : "offline");
    } finally {
      if (restored && alive()) options.onRestore();
      restored = false;
    }
  }

  function run() {
    if (!alive()) return Promise.resolve();
    if (running) return running;
    if (!refresh && !dirty.size) return Promise.resolve();
    const lockName = profileKey("sync", userId);
    running = (async () => {
      if (navigator.locks) await navigator.locks.request(lockName, pass);
      else await pass();
    })().catch(() => {
      refresh = true;
      if (alive()) options.onStatus("retry");
    }).finally(() => {
      running = null;
      if ((refresh || dirty.size) && alive()) schedule(14000);
    });
    return running;
  }

  function schedule(delay: number) {
    if (timeout !== undefined) window.clearTimeout(timeout);
    timeout = window.setTimeout(() => { void run(); }, delay);
  }

  function sync() {
    refresh = true;
    return run();
  }

  const unsubscribe = onProfileWrite((key) => {
    dirty.add(key);
    schedule(1200);
  });
  if (sessionStorage.getItem(importGuestFlag) === "yes") {
    sessionStorage.removeItem(importGuestFlag);
    if (!localStorage.getItem(getMetaKey("imported"))) localStorage.setItem(importPendingKey, "yes");
  }
  return {
    sync,
    retry: () => { void sync(); },
    async backups(game: "pond" | "pirates" = "pond"): Promise<SaveBackup[]> {
      const rows = [...(await list()).values()]
        .filter((row) => row.save_key.startsWith(`backup/${game}/`))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      return Promise.all(rows.map(async (row) => ({ raw: await fetchRaw(row), at: row.updated_at, key: row.save_key })));
    },
    async restoreBackup(raw: string, game: "pond" | "pirates" = "pond") {
      const key = game === "pond" ? POND_KEY : PIRATES_KEY;
      if (!alive() || !options.canRestore()) return;
      const previous = await entryFor(key, userId)?.read();
      if (previous && previous !== raw) {
        const fingerprint = await digest(previous);
        await preserveConflict(key, previous, fingerprint);
      }
      if (!alive() || !options.canRestore()) return;
      if (await entryFor(key, userId)?.read() !== previous) throw new Error("Save changed during restore");
      if (!alive() || !options.canRestore()) return;
      writeProfileText(key, raw);
      await sync();
    },
    stop() {
      stopped = true;
      unsubscribe();
      if (timeout !== undefined) window.clearTimeout(timeout);
    },
  };
}
