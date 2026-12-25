export type DashboardState = { entity_id: string; state: string; controllable?: boolean; can_dim?: boolean; brightness?: number };

export async function readDashboardStates(fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<DashboardState[]> {
  const response = await fetcher('/api/home-assistant/states', { method: 'GET', cache: 'no-store', signal });
  if (!response.ok) throw new Error('Home Assistant ist nicht verfügbar. Anmeldung und Einrichtung prüfen.');
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || !('states' in body) || !Array.isArray(body.states) ||
    !body.states.every((entry: unknown) => entry && typeof entry === 'object' && 'entity_id' in entry && typeof entry.entity_id === 'string' && 'state' in entry && typeof entry.state === 'string')) {
    throw new Error('Ungültige Antwort von Home Assistant.');
  }
  return body.states.map(({ entity_id, state, controllable, can_dim, brightness }: DashboardState) => ({ entity_id, state, ...(controllable === true && entity_id.startsWith('light.') ? { controllable: true } : {}), ...(can_dim === true && entity_id.startsWith('light.') ? { can_dim: true } : {}), ...(entity_id.startsWith('light.') && Number.isInteger(brightness) && brightness! >= 1 && brightness! <= 255 ? {brightness} : {}) }));
}
