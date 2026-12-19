import test from 'node:test';
import assert from 'node:assert/strict';
import { createCoffeeService } from './coffee-service.ts';
import { sqliteTestDb } from './sqlite-test-db.mjs';

function database() {
  return sqliteTestDb(["0005_coffee.sql", "0014_household_activity.sql"]);
}
const request = (revision, data, origin = 'https://nuzzle.test') => new Request('https://nuzzle.test/api/coffee', { method: 'PUT', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ revision, data }) });
const data = { coffees: [{ id: 'a', name: 'A', type: 'normal', available: true, photo: null, profiles: [{ grind: '', amount: '', extractionProfile: '', taste: '', rating: 0, comment: '' }], createdAt: 1, updatedAt: 2 }], profileNames: [] };
test('revision conflict does not overwrite cloud data', async () => {
  const { sql, db } = database();
  const service = createCoffeeService({ db, identify: async () => 'user' });
  assert.equal((await service.PUT(request(0, data))).status, 200);
  assert.equal((await service.PUT(request(0, { ...data, coffees: [] }))).status, 409);
  const response = await service.GET(new Request('https://nuzzle.test/api/coffee'));
  const saved = await response.json(); assert.equal(saved.revision, 1); assert.equal(saved.data.coffees.length, 1);
  assert.deepEqual(sql.prepare("SELECT kind, names FROM household_activity").all().map(row => [row.kind, row.names]), [["coffee-added", '["A"]']]);
  sql.close();
});
test('rejects unauthenticated and cross-origin writes', async () => {
  const { db, sql } = database();
  const denied = createCoffeeService({ db, identify: async () => null });
  assert.equal((await denied.PUT(request(0, data))).status, 401);
  const service = createCoffeeService({ db, identify: async () => 'user' });
  assert.equal((await service.PUT(request(0, data, 'https://example.test'))).status, 403);
  sql.close();
});
