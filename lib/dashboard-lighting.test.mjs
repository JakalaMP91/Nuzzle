import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashboardLightLevels, lightRepresentation } from './dashboard-lighting.ts';

test('only confirmed on lamps illuminate, brightness is bounded, and count is capped', () => {
  const lamps = [
    {entity_id:'light.a',position:[0,0,0],state:'on',brightness:128},
    {entity_id:'light.b',position:[1,0,0],state:'off',brightness:255},
    {entity_id:'light.c',position:[2,0,0],state:'unavailable',brightness:255},
    {entity_id:'light.d',position:[3,0,0],state:'on',brightness:255},
    {entity_id:'light.e',position:[4,0,0],state:'on'},
    {entity_id:'light.f',position:[5,0,0],state:'on',brightness:1},
    {entity_id:'light.g',position:[6,0,0],state:'on',brightness:255},
  ];
  const levels=dashboardLightLevels(lamps);
  assert.deepEqual(levels.map(x=>x.entity_id),['light.a','light.d','light.e','light.f']);
  assert.equal(levels[0].level,128/255); assert.equal(levels[1].level,1); assert.equal(levels[2].level,1); assert.equal(levels[3].level,1/255);
});
test('lamps beyond the pool remain visibly on but explicitly have no simulated room light', () => {
  const lamps = Array.from({length:5}, (_,i)=>({entity_id:`light.${i}`,position:[i,0,0],state:'on'}));
  assert.equal(lightRepresentation(lamps, 'light.0'), 'room');
  assert.equal(lightRepresentation(lamps, 'light.4'), 'marker');
  lamps[0].state='unavailable';
  assert.equal(lightRepresentation(lamps, 'light.0'), 'none');
  assert.equal(lightRepresentation(lamps, 'light.4'), 'room');
});
