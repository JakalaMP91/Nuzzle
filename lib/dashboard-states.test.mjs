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

test('retains explicit controllable flag for light entries', async () => {
 const states=await readDashboardStates(async()=>Response.json({states:[{entity_id:'light.example',state:'off',controllable:true}]}));
 assert.equal(states[0].controllable,true);
});

test('retains validated confirmed brightness', async () => {
 const states=await readDashboardStates(async()=>Response.json({states:[{entity_id:'light.example',state:'on',controllable:true,brightness:85}]}));
 assert.equal(states[0].brightness,85);
});
