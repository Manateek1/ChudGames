import { PIRATES_KEY } from "../../games/pirates/keys";
import { profileKey } from "../profileStorage";
import { PROGRESS_KEY, SETTINGS_KEY } from "../storage";
import { apexCourses } from "../../games/apex/courses";
import { bestRunKey, readCourseBest } from "../../games/apex/race";
import { SAVE_KEY as POND_KEY } from "../../games/pond/farm";
import { legacyWorldKeys, readWorld, writeWorld } from "../../games/buildblox/storage";
import type { SaveData } from "../../games/buildblox/protocol";
import { listLocalWorlds, loadLocalWorld, saveLocalWorld } from "../../games/tideworld/session/local";
import type { LocalWorldInfo } from "../../games/tideworld/session/types";

const courseKeys = new Map<string, string>(apexCourses.map(({ version }) => [bestRunKey(version), version]));
const textKeys = new Set([
  PROGRESS_KEY, SETTINGS_KEY, POND_KEY, PIRATES_KEY, "apex:settings:2", "buildblox.controls.1",
  "fortlite_player_name", "fortlite_fullscreen_hint_hidden", "fortlite_guide_dismissed", ...courseKeys.keys(),
]);

export interface Entry {
  read: () => Promise<string | null>;
  write: (raw: string) => Promise<void>;
}

export function entryFor(key: string, userId: string | undefined): Entry | undefined {
  const profile = { userId, notify: false };
  if (key.startsWith("world/")) {
    const id = key.slice("world/".length);
    return {
      async read() {
        const world = await loadLocalWorld(id, profile);
        if (!world) return null;
        const { name, seed, mode } = world.info;
        return JSON.stringify({ info: { name, seed, mode }, data: world.data });
      },
      async write(raw) {
        const world = JSON.parse(raw) as { info: Omit<LocalWorldInfo, "id">; data: unknown };
        const current = (await listLocalWorlds(profile)).find((item) => item.id === id);
        await saveLocalWorld({ ...world.info, id, revision: current?.revision }, world.data, profile);
      },
    };
  }
  if (key.startsWith("legacy/")) {
    const id = key.slice("legacy/".length);
    return {
      async read() {
        const data = await readWorld(id, profile);
        return data ? JSON.stringify(data) : null;
      },
      async write(raw) {
        await writeWorld(id, JSON.parse(raw) as SaveData, profile);
      },
    };
  }
  if (!textKeys.has(key)) return;
  const storageKey = profileKey(key, userId);
  return {
    async read() {
      const version = courseKeys.get(key);
      if (!version) return localStorage.getItem(storageKey);
      const record = readCourseBest(version, (name) => localStorage.getItem(profileKey(name, userId)));
      return record ? JSON.stringify(record) : null;
    },
    async write(raw) {
      localStorage.setItem(storageKey, raw);
    },
  };
}

export async function localKeys(userId: string | undefined): Promise<string[]> {
  const profile = { userId };
  const [worlds, legacy] = await Promise.allSettled([listLocalWorlds(profile), legacyWorldKeys(profile)]);
  const keys = [...textKeys];
  if (worlds.status === "fulfilled") keys.push(...worlds.value.map(({ id }) => `world/${id}`));
  if (legacy.status === "fulfilled") keys.push(...legacy.value.map((id) => `legacy/${id}`));
  return keys;
}
