export type DashboardAnchor = { entity_id: string; position: [number, number, number]; spot?: string; name?: string; link?: string };

// Some lamps hang on smart plugs, which Home Assistant exposes as switches.
export const lampEntity = /^(light|switch)\.[a-z0-9_]{1,200}$/;

export function validAnchors(value: unknown): value is DashboardAnchor[] {
  return Array.isArray(value) && value.length <= 100 && value.every(item => item && typeof item === 'object' &&
    typeof item.entity_id === 'string' && lampEntity.test(item.entity_id) &&
    Array.isArray(item.position) && item.position.length === 3 && item.position.every((n: unknown) => typeof n === 'number' && Number.isFinite(n)) &&
    (item.spot === undefined || (typeof item.spot === 'string' && /^[a-z0-9_]{1,40}$/.test(item.spot))) &&
    (item.name === undefined || (typeof item.name === 'string' && item.name.trim().length > 0 && item.name.length <= 60)) &&
    (item.link === undefined || (typeof item.link === 'string' && item.link.trim().length > 0 && item.link.length <= 60))) &&
    new Set(value.map(item => item.entity_id)).size === value.length && new Set(value.flatMap(item => item.spot ?? [])).size === value.filter(item => item.spot).length;
}

// One entity has one place, and one prepared lamp spot belongs to one entity.
export function withAnchor(items: DashboardAnchor[], entity_id: string, next: Omit<DashboardAnchor, 'entity_id'> | null): DashboardAnchor[] {
  const rest = items.filter(item => item.entity_id !== entity_id && !(next?.spot && item.spot === next.spot));
  const link = next?.spot ? items.find(item => item.spot === next.spot)?.link : undefined;
  return next ? [...rest, {entity_id, ...(link ? {link} : {}), ...next}] : rest;
}

// Lamps sharing a link are switched together. A group of one is dissolved.
export function linkAnchors(items: DashboardAnchor[], entity_id: string, partner: string | null, name: string): DashboardAnchor[] {
  const unlink = (item: DashboardAnchor) => { const copy = {...item}; delete copy.link; return copy; };
  const link = partner ? items.find(item => item.entity_id === partner)?.link ?? name.slice(0, 60) : null;
  const changed = items.map(item => item.entity_id === entity_id || item.entity_id === partner ? link ? {...item, link} : unlink(item) : item);
  return changed.map(item => item.link && changed.filter(other => other.link === item.link).length < 2 ? unlink(item) : item);
}

// A revised model keeps every assignment whose lamp spot still exists.
// Spots without one start with the entity named in the private model, if any.
export function carryAnchors(items: DashboardAnchor[], spots: {id: string; position: [number, number, number]; entity?: string; link?: string}[]): DashboardAnchor[] {
  const kept = items.flatMap(item => {
    const spot = item.spot && spots.find(value => value.id === item.spot);
    const link = item.link ?? (spot ? spot.link : undefined);
    return spot ? [{...item, position: spot.position, ...(link ? {link} : {})}] : [];
  });
  const preset = spots.flatMap(spot => spot.entity && !kept.some(item => item.spot === spot.id || item.entity_id === spot.entity) ? [{entity_id: spot.entity, position: spot.position, spot: spot.id, ...(spot.link ? {link: spot.link} : {})}] : []);
  return [...kept, ...preset];
}
