import test from 'node:test';
import assert from 'node:assert/strict';
import { createDashboardSyncService, partBytes, partCount } from './dashboard-sync-service.ts';
import { encodePart, decodePart, modelId } from './dashboard-sync.ts';
import { sqliteTestDb } from './sqlite-test-db.mjs';

const url = 'https://nest.test/api/dashboard-model', origin = 'https://nest.test';
const setup = (identity = 'a@example.test') => { const { sql, db } = sqliteTestDb(['0015_dashboard_model.sql']); return { sql, service: createDashboardSyncService({ db, identify: async () => identity }) }; };
const post = (service, body, headers = {}) => service.POST(new Request(url, { method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
const put = (service, id, part, body, headers = {}) => service.PUT(new Request(`${url}?model=${id}&part=${part}`, { method: 'PUT', headers: { origin, ...headers }, body }));
const bytes = new Uint8Array(partBytes + 1001).map((_, i) => i * 31 % 256);
const anchors = [{ entity_id: 'light.a', position: [1, 2, 3], spot: 'a', name: 'Leselampe' }];
async function upload(service, data = bytes) {
  const id = await modelId(data.buffer);
  for (let part = 0; part < partCount(data.length); part++) assert.equal((await put(service, id, part, encodePart(data.subarray(part * partBytes, (part + 1) * partBytes)))).status, 200);
  return { id, name: 'home.glb', size: data.length };
}

test('shared model survives upload, activation and download unchanged', async () => {
  const { service } = setup(), model = await upload(service);
  assert.deepEqual(await (await service.GET(new Request(url))).json(), { revision: 0, model: null, anchors: [] });
  assert.deepEqual(await (await post(service, { revision: 0, model, anchors })).json(), { revision: 1, model, anchors });
  const parts = []; for (let part = 0; part < 2; part++) { const response = await service.GET(new Request(`${url}?model=${model.id}&part=${part}`)); assert.equal(response.headers.get('cache-control'), 'no-store'); parts.push(decodePart(await response.text())); }
  assert.ok(Buffer.concat(parts).equals(Buffer.from(bytes)));
});
test('incomplete models are never activated', async () => {
  const { service } = setup(), id = await modelId(bytes.buffer);
  await put(service, id, 0, encodePart(bytes.subarray(0, partBytes)));
  assert.equal((await post(service, { revision: 0, model: { id, name: 'home.glb', size: bytes.length }, anchors: [] })).status, 422);
  await put(service, id, 1, encodePart(bytes.subarray(partBytes, partBytes + 300)));
  assert.equal((await post(service, { revision: 0, model: { id, name: 'home.glb', size: bytes.length }, anchors: [] })).status, 422);
});
test('stale devices get a conflict and change nothing', async () => {
  const { service } = setup(), model = await upload(service);
  await post(service, { revision: 0, model, anchors });
  assert.equal((await post(service, { revision: 0, model: null, anchors: [] })).status, 409);
  assert.equal((await (await service.GET(new Request(url))).json()).model.id, model.id);
});
test('replacing or removing the model deletes old parts', async () => {
  const { sql, service } = setup(), first = await upload(service); await post(service, { revision: 0, model: first, anchors: [] });
  const second = await upload(service, bytes.slice(0, 500)); await post(service, { revision: 1, model: second, anchors: [] });
  assert.deepEqual(sql.prepare('SELECT DISTINCT model_id AS id FROM dashboard_model_chunk').all().map(row => row.id), [second.id]);
  await post(service, { revision: 2, model: null, anchors: [] });
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM dashboard_model_chunk').get().n, 0);
});
test('access, origin and input are checked', async () => {
  const guest = setup(null).service; assert.equal((await guest.GET(new Request(url))).status, 401); assert.equal((await put(guest, 'a'.repeat(64), 0, 'AAAA')).status, 401);
  const { service } = setup(), id = 'a'.repeat(64);
  assert.equal((await put(service, id, 0, 'AAAA', { origin: 'https://evil.test' })).status, 403);
  assert.equal((await post(service, { revision: 0, model: null, anchors: [] }, { origin: 'https://evil.test' })).status, 403);
  for (const [model, part, body] of [['x', 0, 'AAAA'], [id, 40, 'AAAA'], [id, 0, 'not base64!'], [id, 0, 'A'.repeat(partBytes / 3 * 4 + 4)]]) assert.ok([400, 413].includes((await put(service, model, part, body)).status));
  for (const body of [{ revision: 0, model: null, anchors }, { revision: 'x', model: null, anchors: [] }, { revision: 0, model: { id, name: '', size: 3 }, anchors: [] }]) assert.equal((await post(service, body)).status, 400);
  assert.equal((await createDashboardSyncService({ identify: async () => 'a' }).GET(new Request(url))).status, 503);
});
