import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDashboardStates } from './dashboard-states.ts';

test('loads the read-only entity states with a GET and no cache', async () => {
  let options;
  const result = await readDashboardStates(async (url, init) => {
    assert.equal(url, '/api/home-assistant/states'); options = init;
    return Response.json({ states: [{ entity_id: 'sensor.example', state: '21' }] });
  });
  assert.deepEqual(result, [{ entity_id: 'sensor.example', state: '21' }]);
  assert.equal(options.method, 'GET');
  assert.equal(options.cache, 'no-store');
});
