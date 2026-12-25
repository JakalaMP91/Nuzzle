import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { markerVisible, nonOverlappingMarkers } from './dashboard-marker-visibility.ts';

test('model geometry hides an anchor behind a front surface', () => {
  const camera = new THREE.PerspectiveCamera(45, 1, .01, 100); camera.position.set(0,0,5); camera.lookAt(0,0,0); camera.updateMatrixWorld();
  const model = new THREE.Group(); const material = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(4,4), material); wall.position.z=1; model.add(wall);model.updateMatrixWorld(true);
  assert.equal(markerVisible(camera,model,new THREE.Vector3(0,0,0)),false);
  assert.equal(markerVisible(camera,model,new THREE.Vector3(0,0,1)),true);
  wall.geometry.dispose();material.dispose();
});
test('a very thin foreground wall occludes at every scale without hiding the anchored face', () => {
  for (const scale of [0.01, 1, 1000]) {
    const camera = new THREE.PerspectiveCamera(45, 1, scale*.001, scale*100); camera.position.set(0,0,5*scale); camera.lookAt(0,0,0); camera.updateMatrixWorld();
    const model = new THREE.Group(), material = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(4*scale,4*scale), material); model.add(surface); model.updateMatrixWorld(true);
    assert.equal(markerVisible(camera,model,new THREE.Vector3(0,0,0)),true, `same surface at ${scale}`);
    assert.equal(markerVisible(camera,model,new THREE.Vector3(0,0,scale*.000001)),false, `unanchored point in front of a surface at ${scale}`);
    const coincident = new THREE.Mesh(new THREE.PlaneGeometry(4*scale,4*scale), material); model.add(coincident);model.updateMatrixWorld(true);
    assert.equal(markerVisible(camera,model,new THREE.Vector3(0,0,0)),false, `ambiguous unrelated surface at ${scale}`);model.remove(coincident);coincident.geometry.dispose();
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(4*scale,4*scale), material); wall.position.z=scale*.00001; model.add(wall);model.updateMatrixWorld(true);
    assert.equal(markerVisible(camera,model,new THREE.Vector3(0,0,0)),false, `thin wall at ${scale}`);
    surface.geometry.dispose();wall.geometry.dispose();material.dispose();
  }
});
test('coincident triangles in the same mesh are ambiguous, ordinary shared edges are not', () => {
  const camera = new THREE.PerspectiveCamera(45, 1, .01, 100); camera.position.set(0,0,5);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const plane=new THREE.PlaneGeometry(4,4).toNonIndexed(), position=plane.getAttribute('position');
  const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}), model=new THREE.Group(), mesh=new THREE.Mesh(plane,material);model.add(mesh);model.updateMatrixWorld(true);
  assert.equal(markerVisible(camera,model,new THREE.Vector3(0,0,0)),true,'adjacent triangulated edge');
  const merged=new THREE.BufferGeometry(), vertices=new Float32Array(position.array.length*2);vertices.set(position.array);vertices.set(position.array,position.array.length);merged.setAttribute('position',new THREE.BufferAttribute(vertices,3));
  mesh.geometry=merged;model.updateMatrixWorld(true);
  assert.equal(markerVisible(camera,model,new THREE.Vector3(.5,.2,0)),false,'coincident same-mesh face');
  assert.equal(markerVisible(camera,model,new THREE.Vector3(0,0,0)),false,'coincident same-mesh edge');
  const overlap=new THREE.BufferGeometry();overlap.setAttribute('position',new THREE.Float32BufferAttribute([-2,0,0,2,0,0,0,2,0, -2,0,0,2,0,0,0,1,0],3));mesh.geometry=overlap;model.updateMatrixWorld(true);
  assert.equal(markerVisible(camera,model,new THREE.Vector3(0,0,0)),false,'overlapping triangles that share an edge are ambiguous');
  plane.dispose();merged.dispose();overlap.dispose();material.dispose();
});
test('overlapping labels retain only the nearest anchor', () => {
  const items=[{id:'far',x:100,y:100,width:100,height:44,depth:5},{id:'near',x:105,y:100,width:100,height:44,depth:1},{id:'apart',x:350,y:100,width:80,height:44,depth:3}];
  assert.deepEqual([...nonOverlappingMarkers(items)].sort(),['apart','near']);
});
