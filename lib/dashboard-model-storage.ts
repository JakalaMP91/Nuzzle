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
async function write(expected: string | null, file: File | null): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite'); const store = tx.objectStore(storeName); const request = store.get('current');
      let failure: unknown;
      tx.oncomplete = () => resolve(); tx.onabort = () => reject(failure ?? tx.error ?? new Error('Model write failed')); tx.onerror = () => {};
      request.onsuccess = () => {
        try {
          if (versionOf(request.result) !== expected) throw new ModelChangedError('Model changed in another tab');
          if (file) store.put({name:file.name,blob:file,version:crypto.randomUUID()}, 'current');
          else store.put({deleted:true,version:crypto.randomUUID()}, 'current');
        } catch (error) { failure = error; tx.abort(); }
      };
    });
  } catch (error) {
    if (error instanceof ModelChangedError) notify();
    throw error;
  } finally { db.close(); }
  notify();
}
export async function saveDashboardModel(file: File, expected: string | null): Promise<void> { await write(expected, file); }
export async function deleteDashboardModel(expected: string | null): Promise<void> { await write(expected, null); }
