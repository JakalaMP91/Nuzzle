import * as THREE from 'three';

function sharedEdgeAtAnchor(a: THREE.Intersection, b: THREE.Intersection, anchor: THREE.Vector3, epsilon: number): boolean {
  if (a.object !== b.object || !(a.object instanceof THREE.Mesh) || a.object instanceof THREE.InstancedMesh || !a.face || !b.face) return false;
  const mesh = a.object;
  const vertices = (face: THREE.Face) => [face.a,face.b,face.c].map(index => mesh.getVertexPosition(index,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
  const first = vertices(a.face), second = vertices(b.face);
  const common = first.filter(vertex => second.some(other => vertex.equals(other)));
  if (common.length !== 2) return false;
  const firstOpposite = first.find(vertex => !common.some(shared => shared.equals(vertex)));
  const secondOpposite = second.find(vertex => !common.some(shared => shared.equals(vertex)));
  if (!firstOpposite || !secondOpposite) return false;
  const edge = common[1].clone().sub(common[0]);
  const firstSide = edge.clone().cross(firstOpposite.clone().sub(common[0])).normalize();
  const secondSide = edge.clone().cross(secondOpposite.clone().sub(common[0])).normalize();
  // Coplanar triangles on the same side overlap even if their edge is shared.
  if (firstSide.dot(secondSide) > 1 - 1e-10) return false;
  const segment = new THREE.Line3(common[0], common[1]);
  const nearest = segment.closestPointToPoint(anchor, true, new THREE.Vector3());
  return nearest.distanceTo(anchor) <= epsilon;
}

export function markerVisible(camera: THREE.Camera, model: THREE.Object3D, anchor: THREE.Vector3): boolean {
  const origin = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const direction = anchor.clone().sub(origin); const distance = direction.length();
  if (!Number.isFinite(distance) || distance <= 0) return false;
  const epsilon = Math.max(distance, Math.abs(anchor.x), Math.abs(anchor.y), Math.abs(anchor.z), Number.MIN_VALUE) * Number.EPSILON * 32;
  const ray = new THREE.Raycaster(origin, direction.normalize(), 0, distance + epsilon);
  const hits = ray.intersectObject(model, true);
  const surface = hits.reduce<THREE.Intersection | null>((best, hit) => Math.abs(hit.distance - distance) <= epsilon && (!best || Math.abs(hit.distance-distance) < Math.abs(best.distance-distance)) ? hit : best, null);
  // Only a genuine shared edge of adjacent triangles can have a second hit.
  return !!surface && !hits.some(hit => hit !== surface && hit.distance <= surface.distance + epsilon && !sharedEdgeAtAnchor(surface, hit, anchor, epsilon));
}
export type ScreenMarker = {id:string; x:number; y:number; width:number; height:number; depth:number};
export function nonOverlappingMarkers(markers: ScreenMarker[]): Set<string> {
  const selected: ScreenMarker[] = [];
  for (const marker of [...markers].sort((a,b) => a.depth-b.depth || a.id.localeCompare(b.id))) {
    if (!selected.some(other => Math.abs(marker.x-other.x) < (marker.width+other.width)/2 && Math.abs(marker.y-other.y) < (marker.height+other.height)/2)) selected.push(marker);
  }
  return new Set(selected.map(marker => marker.id));
}
