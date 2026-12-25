export type LitAnchor = { entity_id:string; position:[number,number,number]; state:string; brightness?:number };
export function dashboardLightLevels(anchors: LitAnchor[]): (LitAnchor & {level:number})[] {
  return anchors.filter(anchor => anchor.state === 'on' && anchor.position.length === 3 && anchor.position.every(Number.isFinite)).slice(0,4).map(anchor => ({...anchor,level: Number.isInteger(anchor.brightness) && anchor.brightness! >= 1 && anchor.brightness! <= 255 ? anchor.brightness! / 255 : 1}));
}
export function lightRepresentation(anchors: LitAnchor[], entity: string): 'room' | 'marker' | 'none' {
  if (!anchors.some(anchor => anchor.entity_id === entity && anchor.state === 'on')) return 'none';
  return dashboardLightLevels(anchors).some(anchor => anchor.entity_id === entity) ? 'room' : 'marker';
}
