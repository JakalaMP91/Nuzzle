import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashboardFarPlane } from './dashboard-camera.ts';

test('far plane contains model at maximum zoom-out and after panning', () => {
  const radius = 2;
  const maximumDistance = radius * 30;
  // Camera can orbit away from the target and pan the target away from the model.
  for (const cameraDistanceFromModel of [maximumDistance, maximumDistance + radius * 100]) {
    assert.ok(dashboardFarPlane(cameraDistanceFromModel, radius) > cameraDistanceFromModel + radius);
  }
});
