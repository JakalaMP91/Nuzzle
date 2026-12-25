import { withDashboardModelLock } from './dashboard-model-lock.ts';
import { validAnchors, type DashboardAnchor } from './dashboard-anchors.ts';

const database = 'nuzzle-dashboard-model';
const storeName = 'model';
const channelName = 'nuzzle-dashboard-model-change';
const eventName = 'nuzzle-dashboard-model-changed';
export type ModelSnapshot = { file: File | null; version: string | null };
export class ModelChangedError extends Error {}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onblocked = () => { blocked = true; reject(new Error('IndexedDB blocked')); };
    request.onsuccess = () => {
      if (blocked) { request.result.close(); return; }
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}
function versionOf(value: unknown): string | null {
  if (value === undefined) return null;
  if (value && typeof value === 'object' && 'deleted' in value && value.deleted === true && 'version' in value && typeof value.version === 'string') return value.version;
  if (!value || typeof value !== 'object' || !('blob' in value) || !(value.blob instanceof Blob) || !('name' in value) || typeof value.name !== 'string') throw new Error('Invalid stored model');
  return 'version' in value && typeof value.version === 'string' ? value.version : 'legacy';
}
export async function readDashboardModel(): Promise<ModelSnapshot> {
  const db = await openDatabase();
  try {
    const value = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly'); const request = tx.objectStore(storeName).get('current');
      tx.oncomplete = () => resolve(request.result); tx.onabort = () => reject(tx.error); tx.onerror = () => reject(tx.error);
    });
    const version = versionOf(value);
    if (version === null) return {file:null,version};
    if (value && typeof value === 'object' && 'deleted' in value && value.deleted === true) return {file:null,version};
    const record = value as {blob:Blob;name:string};
    return {file:new File([record.blob], record.name, {type:record.blob.type}),version};
  } finally { db.close(); }
}
function notify(): void {
  window.dispatchEvent(new Event(eventName));
  try { const channel = new BroadcastChannel(channelName); channel.postMessage('changed'); channel.close(); } catch { /* Focus refresh remains available. */ }
}
export function subscribeDashboardModel(callback: () => void): () => void {
  window.addEventListener(eventName, callback);
  window.addEventListener('focus', callback);
  let channel: BroadcastChannel | undefined;
  try { channel = new BroadcastChannel(channelName); channel.onmessage = callback; } catch { /* Focus refresh remains available. */ }
  return () => { window.removeEventListener(eventName, callback); window.removeEventListener('focus', callback); channel?.close(); };
}
export type SharedCopy = { version: string; anchors: DashboardAnchor[]; revision: number };
async function write(expected: string | null, file: File | null, shared?: SharedCopy, anchors: DashboardAnchor[] = []): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite'); const store = tx.objectStore(storeName); const request = store.get('current');
      let failure: unknown;
      tx.oncomplete = () => resolve(); tx.onabort = () => reject(failure ?? tx.error ?? new Error('Model write failed')); tx.onerror = () => {};
      request.onsuccess = () => {
        try {
          if (versionOf(request.result) !== expected) throw new ModelChangedError('Model changed in another tab');
          store.delete('anchors'); store.delete('shared');
          const version = shared?.version ?? crypto.randomUUID();
          if (file) {
            store.put({name:file.name,blob:file,version}, 'current');
            const items = shared?.anchors ?? anchors;
            if (items.length) store.put({version,items}, 'anchors');
            if (shared) store.put({version,revision:shared.revision}, 'shared');
          }
          else store.put({deleted:true,version}, 'current');
        } catch (error) { failure = error; tx.abort(); }
      };
    });
  } catch (error) {
    if (error instanceof ModelChangedError) notify();
    throw error;
  } finally { db.close(); }
  notify();
}
export async function saveDashboardModel(file: File, expected: string | null, anchors: DashboardAnchor[] = []): Promise<void> { await withDashboardModelLock(() => write(expected, file, undefined, anchors)); }
export async function deleteDashboardModel(expected: string | null): Promise<void> { await withDashboardModelLock(() => write(expected, null)); }

export type { DashboardAnchor } from './dashboard-anchors.ts';

export async function readDashboardAnchors(version: string): Promise<DashboardAnchor[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly'); const store = tx.objectStore(storeName);
      const model = store.get('current'); const anchors = store.get('anchors');
      tx.oncomplete = () => {
        try {
          if (versionOf(model.result) !== version || !model.result || model.result.deleted) return resolve([]);
          const record = anchors.result;
          resolve(record && record.version === version && validAnchors(record.items) ? record.items : []);
        } catch (error) { reject(error); }
      };
      tx.onabort = () => reject(tx.error); tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// A shared model carries the server revision it was last aligned with.
export async function readSharedRevision(version: string): Promise<number | null> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly'); const request = tx.objectStore(storeName).get('shared');
      tx.oncomplete = () => { const record = request.result; resolve(record?.version === version && Number.isInteger(record.revision) ? record.revision : null); };
      tx.onabort = () => reject(tx.error); tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}
export async function storeSharedModel(expected: string | null, file: File, shared: SharedCopy): Promise<void> {
  if (!validAnchors(shared.anchors)) throw new Error('Invalid anchors');
  await withDashboardModelLock(() => write(expected, file, shared));
}
// revision null keeps the assignments on this device only.
export async function storeAnchors(version: string, items: DashboardAnchor[], revision: number | null): Promise<void> {
  if (!validAnchors(items)) throw new Error('Invalid anchors');
  await withDashboardModelLock(async () => {
    const db = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite'); const store = tx.objectStore(storeName); const model = store.get('current'); let failure: unknown;
        tx.oncomplete = () => resolve(); tx.onabort = () => reject(failure ?? tx.error ?? new Error('Anchor write failed')); tx.onerror = () => {};
        model.onsuccess = () => {
          try {
            if (versionOf(model.result) !== version || !model.result || model.result.deleted) throw new ModelChangedError('Model changed');
            store.put({version, items}, 'anchors');
            if (revision === null) store.delete('shared'); else store.put({version, revision}, 'shared');
          } catch (error) { failure = error; tx.abort(); }
        };
      });
    } finally { db.close(); }
  });
  notify();
}
