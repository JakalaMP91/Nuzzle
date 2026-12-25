import { carryAnchors, linkAnchors, withAnchor, type DashboardAnchor } from './dashboard-anchors.ts';
import { deleteDashboardModel, readDashboardAnchors, readDashboardModel, readSharedRevision, saveDashboardModel, storeAnchors, storeSharedModel } from './dashboard-model-storage.ts';
import { partBytes, partCount, type SharedModel, type SharedState } from './dashboard-sync-service.ts';

const endpoint = '/api/dashboard-model';
export type SyncStatus = 'checking' | 'shared' | 'local' | 'differs' | 'empty' | 'offline';
export type SyncState = { status: SyncStatus; progress: number | null };
export class SyncConflictError extends Error {}

let state: SyncState = { status: 'checking', progress: null };
const listeners = new Set<() => void>();
const publish = (next: Partial<SyncState>) => { state = { ...state, ...next }; listeners.forEach(listener => listener()); };
export const syncState = () => state;
export function subscribeSync(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

export async function modelId(bytes: ArrayBuffer): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
}
export function encodePart(bytes: Uint8Array): string {
  let binary = ''; for (let i = 0; i < bytes.length; i += 8190) binary += String.fromCharCode(...bytes.subarray(i, i + 8190));
  return btoa(binary);
}
export function decodePart(content: string): Uint8Array<ArrayBuffer> {
  const binary = atob(content), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(endpoint + path, { cache: 'no-store', signal: AbortSignal.timeout(60000), ...init });
  if (response.status === 409) throw new SyncConflictError('Changed on another device');
  if (!response.ok) throw new Error('Shared model storage unavailable');
  return response;
}
const readShared = async () => await (await request('')).json() as SharedState;
const writeShared = async (body: SharedState) => await (await request('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json() as SharedState;

// Three transfers at a time keep phones responsive.
async function eachPart(count: number, run: (part: number) => Promise<void>) {
  let next = 0, done = 0; publish({ progress: 0 });
  try { await Promise.all(Array.from({ length: Math.min(3, count) }, async () => { while (next < count) { await run(next++); publish({ progress: ++done / count }); } })); }
  finally { publish({ progress: null }); }
}
async function download(model: SharedModel): Promise<File> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  await eachPart(partCount(model.size), async part => { parts[part] = decodePart(await (await request(`?model=${model.id}&part=${part}`)).text()); });
  const file = new File(parts, model.name, { type: 'model/gltf-binary' });
  if (file.size !== model.size || await modelId(await file.arrayBuffer()) !== model.id) throw new Error('Model transfer damaged');
  return file;
}

async function align(replaceLocal: boolean): Promise<SyncStatus> {
  const remote = await readShared(), local = await readDashboardModel();
  const revision = local.file && local.version ? await readSharedRevision(local.version) : null;
  if (!remote.model) {
    if (revision !== null) { await deleteDashboardModel(local.version); return 'empty'; }
    return local.file ? 'local' : 'empty';
  }
  if (local.version !== remote.model.id) {
    // A model that was only ever chosen on this device is never replaced silently.
    if (local.file && revision === null && !replaceLocal) return 'differs';
    await storeSharedModel(local.version, await download(remote.model), { version: remote.model.id, anchors: remote.anchors, revision: remote.revision });
  } else if (revision !== remote.revision) await storeAnchors(local.version, remote.anchors, remote.revision);
  return 'shared';
}
let running: Promise<void> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> { const result = running.then(task); running = result.then(() => {}, () => {}); return result; }

export function syncDashboardModel(replaceLocal = false): Promise<void> {
  return serial(async () => { try { publish({ status: await align(replaceLocal) }); } catch { publish({ status: 'offline' }); } });
}
// Keeps assignments of lamp spots that also exist in the new model.
export function chooseDashboardModel(file: File, expected: string | null, spots: { id: string; position: [number, number, number]; entity?: string; link?: string }[]): Promise<void> {
  return serial(async () => {
    const previous = expected ? await readDashboardAnchors(expected) : [];
    await saveDashboardModel(file, expected, carryAnchors(previous, spots));
    publish({ status: 'local' });
  });
}
export function shareDashboardModel(): Promise<void> {
  return serial(async () => {
    const local = await readDashboardModel(); if (!local.file || !local.version) throw new Error('No model');
    const bytes = await local.file.arrayBuffer(), id = await modelId(bytes), remote = await readShared();
    const anchors = await readDashboardAnchors(local.version);
    await eachPart(partCount(bytes.byteLength), async part => { await request(`?model=${id}&part=${part}`, { method: 'PUT', body: encodePart(new Uint8Array(bytes, part * partBytes, Math.min(partBytes, bytes.byteLength - part * partBytes))) }); });
    const saved = await writeShared({ revision: remote.revision, model: { id, name: local.file.name.slice(0, 200), size: bytes.byteLength }, anchors });
    await storeSharedModel(local.version, local.file, { version: id, anchors: saved.anchors, revision: saved.revision });
    publish({ status: 'shared' });
  });
}
export function removeDashboardModel(expected: string | null): Promise<void> {
  return serial(async () => {
    if (expected && await readSharedRevision(expected) !== null) { const remote = await readShared(); await writeShared({ revision: remote.revision, model: null, anchors: [] }); }
    await deleteDashboardModel(expected); publish({ status: 'empty' });
  });
}
export const assignLamp = (version: string, entity: string, next: Omit<DashboardAnchor, 'entity_id'> | null) => changeAnchors(version, items => withAnchor(items, entity, next));
export const linkLamps = (version: string, entity: string, partner: string | null, name: string) => changeAnchors(version, items => linkAnchors(items, entity, partner, name));
function changeAnchors(version: string, change: (items: DashboardAnchor[]) => DashboardAnchor[]): Promise<void> {
  return serial(async () => {
    const revision = await readSharedRevision(version);
    if (revision === null) { await storeAnchors(version, change(await readDashboardAnchors(version)), null); return; }
    const remote = await readShared();
    if (remote.model?.id !== version) { publish({ status: await align(false) }); throw new SyncConflictError('Model changed'); }
    const saved = await writeShared({ ...remote, anchors: change(remote.anchors) });
    await storeAnchors(version, saved.anchors, saved.revision);
  });
}
