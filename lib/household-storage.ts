import { householdKeys, parseHouseholdData, type HouseholdData } from "./household-data.ts";
import type { SyncBase } from "./sync-policy.ts";

const database = "nuzzle-household";
const stateStore = "state";
const backupStore = "backups";
const stateKey = "household";
const markerKey = "nest-household-idb-v1";
export const householdChangeChannel = "nuzzle-household-change";

export type HouseholdState = { data: HouseholdData | null; base: SyncBase | null };
export type StoredHousehold = HouseholdState & { version: string | null | undefined };
type Normalize = (data: HouseholdData) => HouseholdData;

export class HouseholdStorageError extends Error {
  constructor() {
    super("Die Haushaltsdaten konnten auf diesem Gerät nicht gelesen oder gespeichert werden.");
    this.name = "HouseholdStorageError";
  }
}

export class HouseholdChangedError extends Error {
  constructor() {
    super("Ein anderer Tab hat die Haushaltsdaten geändert.");
    this.name = "HouseholdChangedError";
  }
}

export class HouseholdDraftChangedError extends Error {
  constructor() {
    super("Der Entwurf hat sich während des Abgleichs geändert. Prüfe den aktuellen Stand erneut.");
    this.name = "HouseholdDraftChangedError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));

function parseBase(value: unknown): SyncBase | null {
  if (
    !isRecord(value) ||
    typeof value.revision !== "number" ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 0 ||
    typeof value.data !== "string"
  )
    return null;
  try {
    const data = parseHouseholdData(JSON.parse(value.data), Infinity);
    return data ? { revision: value.revision, data: JSON.stringify(data) } : null;
  } catch {
    return null;
  }
}

function versionOf(value: unknown): StoredHousehold["version"] {
  if (value === undefined) return undefined;
  return isRecord(value) && typeof value.version === "string" && value.version ? value.version : null;
}

function parseStored(value: unknown): StoredHousehold {
  const version = versionOf(value);
  if (typeof version !== "string" || !isRecord(value)) return { version, data: null, base: null };
  const base = parseBase(value.base);
  try {
    return { version, data: parseHouseholdData(value.data, Infinity), base };
  } catch {
    return { version, data: null, base };
  }
}

function parseLegacyData(
  raw: string | null,
  basePresent: boolean,
  initial: HouseholdData,
  normalize: Normalize,
): HouseholdData | null {
  if (raw === null) return null;
  try {
    const legacy: unknown = JSON.parse(raw);
    if (!isRecord(legacy) || !Array.isArray(legacy.items) || !Array.isArray(legacy.recipes)) return null;
    const data = Object.fromEntries(
      householdKeys.map((key) => {
        // Older local-only snapshots may predate a section. Never fill gaps
        // against a known sync ancestor, as they could be mistaken for deletions.
        const missing = !Object.hasOwn(legacy, key) && !basePresent;
        return [key, missing ? (key === "taskLanes" ? initial.taskLanes : []) : legacy[key]];
      }),
    ) as HouseholdData;
    if (householdKeys.some((key) => !Array.isArray(data[key]))) return null;
    if (basePresent) return parseHouseholdData(data, Infinity);
    return parseHouseholdData(normalize(data), Infinity);
  } catch {
    return null;
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore(stateStore);
      request.result.createObjectStore(backupStore, { autoIncrement: true });
    };
    request.onblocked = () => {
      blocked = true;
      reject(new HouseholdStorageError());
    };
    request.onerror = () => reject(new HouseholdStorageError());
    request.onsuccess = () => {
      if (blocked) {
        request.result.close();
        return;
      }
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}

export async function readHouseholdState(): Promise<StoredHousehold> {
  const db = await openDatabase().catch(() => {
    throw new HouseholdStorageError();
  });
  try {
    const raw = await new Promise<unknown>((resolve, reject) => {
      const transaction = db.transaction(stateStore, "readonly");
      const request = transaction.objectStore(stateStore).get(stateKey);
      transaction.onabort = () => reject(new HouseholdStorageError());
      transaction.oncomplete = () => resolve(request.result);
    });
    return parseStored(raw);
  } catch {
    throw new HouseholdStorageError();
  } finally {
    db.close();
  }
}

export async function writeHouseholdState(
  expected: StoredHousehold["version"],
  state: HouseholdState,
  backup = false,
  guard?: () => boolean,
): Promise<StoredHousehold> {
  const db = await openDatabase().catch(() => {
    throw new HouseholdStorageError();
  });
  try {
    const version = Array.from(crypto.getRandomValues(new Uint32Array(4)), (word) =>
      word.toString(16).padStart(8, "0"),
    ).join("");
    const next = { ...state, version };
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([stateStore, backupStore], "readwrite");
      const store = transaction.objectStore(stateStore);
      const request = store.get(stateKey);
      let failure: Error | undefined;
      transaction.onabort = () => reject(failure ?? new HouseholdStorageError());
      transaction.oncomplete = () => resolve();
      request.onsuccess = () => {
        const previous: unknown = request.result;
        if (versionOf(previous) !== expected) failure = new HouseholdChangedError();
        else if (guard && !guard()) failure = new HouseholdDraftChangedError();
        if (failure) {
          transaction.abort();
          return;
        }
        try {
          if (backup && previous !== undefined)
            transaction.objectStore(backupStore).add({ createdAt: Date.now(), state: previous });
          store.put(next, stateKey);
        } catch {
          transaction.abort();
        }
      };
    });
    if (expected === undefined) {
      try {
        localStorage.setItem(markerKey, "1");
      } catch {
        /* IndexedDB is already committed. */
      }
    }
    return next;
  } catch (error) {
    if (error instanceof HouseholdChangedError || error instanceof HouseholdDraftChangedError) throw error;
    throw new HouseholdStorageError();
  } finally {
    db.close();
  }
}

export async function initializeHousehold(initial: HouseholdData, normalize: Normalize): Promise<StoredHousehold> {
  const stored = await readHouseholdState();
  if (stored.version !== undefined) return stored;
  let raw: string | null;
  let rawBase: string | null;
  let marker: string | null;
  let hasLegacyBackup = false;
  try {
    raw = localStorage.getItem("nest-local-v1");
    rawBase = localStorage.getItem("nest-sync-v1");
    marker = localStorage.getItem(markerKey);
    if (raw === null && rawBase === null && marker === null) {
      hasLegacyBackup = Object.keys(localStorage).some((key) => key.startsWith("nest-backup-"));
    }
  } catch {
    throw new HouseholdStorageError();
  }
  let base: SyncBase | null = null;
  try {
    base = parseBase(JSON.parse(rawBase ?? "null"));
  } catch {
    /* A damaged ancestor requires an explicit connection choice. */
  }
  // An old snapshot may survive eviction of IndexedDB. It is stale once the
  // marker exists and must not silently become the current working copy again.
  const data = marker === null ? parseLegacyData(raw, rawBase !== null, initial, normalize) : null;
  const fresh = raw === null && rawBase === null && marker === null && !hasLegacyBackup;
  try {
    return await writeHouseholdState(undefined, { data: fresh ? initial : data, base });
  } catch (error) {
    if (error instanceof HouseholdChangedError) return readHouseholdState();
    throw error;
  }
}
