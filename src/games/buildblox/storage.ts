import type { BlockEdit, Realm, SaveData } from "./protocol";
import { activeProfile, notifyProfileWrite, profileKey } from "../../engine/profileStorage";

const realms: Realm[] = ["surface", "underdeep", "skyreach"];
const regionWidth = 32 * 16;
const writes = new Map<string, Promise<void>>();
const databases = new Map<string, Promise<IDBDatabase>>();

function openDatabase(userId: string | undefined): Promise<IDBDatabase> {
  const name = profileKey("chudgames-buildblox", userId);
  const existing = databases.get(name);
  if (existing) return existing;
  const database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("worlds");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error: unknown) => {
    databases.delete(name);
    throw error;
  });
  databases.set(name, database);
  return database;
}

interface RegionPacket { realm: Realm; x: number; z: number; data: ArrayBuffer }
type StoredWorld = Omit<SaveData, "realms"> & { regions: RegionPacket[] };

export function encodeRegions(edits: SaveData["realms"]): RegionPacket[] {
  const packets: RegionPacket[] = [];
  for (const realm of realms) {
    const groups = new Map<string, { x: number; z: number; edits: BlockEdit[] }>();
    for (const edit of edits[realm]) {
      const x = Math.floor(edit[0] / regionWidth);
      const z = Math.floor(edit[2] / regionWidth);
      const key = x + "," + z;
      const group = groups.get(key) ?? { x, z, edits: [] };
      group.edits.push(edit);
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      const data = new ArrayBuffer(group.edits.length * 8);
      const view = new DataView(data);
      group.edits.forEach(([x, y, z, code], index) => {
        const offset = index * 8;
        view.setUint16(offset, x - group.x * regionWidth, true);
        view.setInt16(offset + 2, y, true);
        view.setUint16(offset + 4, z - group.z * regionWidth, true);
        view.setUint16(offset + 6, code, true);
      });
      packets.push({ realm, x: group.x, z: group.z, data });
    }
  }
  return packets;
}

export function decodeRegions(packets: RegionPacket[]): SaveData["realms"] {
  const edits: SaveData["realms"] = { surface: [], underdeep: [], skyreach: [] };
  for (const { realm, x, z, data } of packets) {
    const view = new DataView(data);
    for (let offset = 0; offset + 8 <= view.byteLength; offset += 8) {
      edits[realm].push([
        x * regionWidth + view.getUint16(offset, true),
        view.getInt16(offset + 2, true),
        z * regionWidth + view.getUint16(offset + 4, true),
        view.getUint16(offset + 6, true),
      ]);
    }
  }
  return edits;
}

export async function readWorld(key: string, profile = { userId: activeProfile() }): Promise<SaveData | undefined> {
  await writes.get(profileKey(key, profile.userId))?.catch(() => undefined);
  const db = await openDatabase(profile.userId);
  const record = await new Promise<StoredWorld | undefined>((resolve, reject) => {
    const request = db.transaction("worlds", "readonly").objectStore("worlds").get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  if (record) {
    const { regions, ...data } = record;
    return { ...data, realms: decodeRegions(regions) };
  }
}

export function writeWorld(key: string, world: SaveData, profile = { userId: activeProfile(), notify: true }): Promise<void> {
  const storageKey = profileKey(key, profile.userId);
  const previous = writes.get(storageKey);
  const write = (previous?.catch(() => undefined) ?? Promise.resolve()).then(async () => {
    const db = await openDatabase(profile.userId);
    const { realms: edits, ...data } = world;
    const record: StoredWorld = { ...data, regions: encodeRegions(edits) };
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("worlds", "readwrite");
      transaction.objectStore("worlds").put(record, key);
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
    });
  });
  writes.set(storageKey, write);
  const clear = (): void => {
    if (writes.get(storageKey) === write) writes.delete(storageKey);
  };
  void write.then(() => {
    clear();
    if (profile.notify) notifyProfileWrite(profile.userId, `legacy/${key}`);
  }, clear);
  return write;
}

export async function legacyWorldKeys(profile = { userId: activeProfile() }): Promise<string[]> {
  const db = await openDatabase(profile.userId);
  return new Promise((resolve,reject)=>{
    const request=db.transaction("worlds").objectStore("worlds").getAllKeys();
    request.onsuccess=()=>resolve(request.result.filter((key):key is string=>typeof key==="string"));
    request.onerror=()=>reject(request.error);
  });
}
