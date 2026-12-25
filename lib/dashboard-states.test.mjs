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

test('retains explicit dimming only for lights', async () => {
 const states=await readDashboardStates(async()=>Response.json({states:[{entity_id:'light.dim',state:'off',can_dim:true},{entity_id:'light.plug',state:'on',can_dim:'true'},{entity_id:'switch.other',state:'on',can_dim:true}]}));
 assert.equal(states[0].can_dim,true); assert.equal(states[1].can_dim,undefined); assert.equal(states[2].can_dim,undefined);
});

test('retains validated confirmed brightness', async () => {
 const states=await readDashboardStates(async()=>Response.json({states:[{entity_id:'light.example',state:'on',controllable:true,brightness:85}]}));
 assert.equal(states[0].brightness,85);
});
