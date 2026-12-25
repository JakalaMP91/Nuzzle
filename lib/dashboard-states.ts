import { lampEntity } from './dashboard-anchors.ts';
import type { MediaInfo, MediaItem } from './home-assistant-media.ts';

export type DashboardState = { media?: MediaInfo; entity_id: string; state: string; controllable?: boolean; can_dim?: boolean; brightness?: number };

export async function readDashboardStates(fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<DashboardState[]> {
  const response = await fetcher('/api/home-assistant/states', { method: 'GET', cache: 'no-store', signal });
  if (!response.ok) throw new Error('Home Assistant ist nicht verfügbar. Anmeldung und Einrichtung prüfen.');
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || !('states' in body) || !Array.isArray(body.states) ||
    !body.states.every((entry: unknown) => entry && typeof entry === 'object' && 'entity_id' in entry && typeof entry.entity_id === 'string' && 'state' in entry && typeof entry.state === 'string')) {
    throw new Error('Ungültige Antwort von Home Assistant.');
  }
  return body.states.map(({ entity_id, state, controllable, can_dim, brightness, media }: DashboardState) => ({ entity_id, state, ...(controllable === true && (lampEntity.test(entity_id) || entity_id.startsWith('media_player.')) ? { controllable: true } : {}), ...(can_dim === true && entity_id.startsWith('light.') ? { can_dim: true } : {}), ...(entity_id.startsWith('light.') && Number.isInteger(brightness) && brightness! >= 1 && brightness! <= 255 ? {brightness} : {}), ...(entity_id.startsWith('media_player.') && Array.isArray(media?.can) ? {media} : {}) }));
}

export type MediaCommand = { entity_id: string; action: 'play' | 'pause' | 'next' | 'previous' } | { entity_id: string; action: 'volume'; volume: number } | { entity_id: string; action: 'start'; type: string; id: string };
async function mediaRequest(body: object): Promise<Record<string, unknown>> {
  const response = await fetch('/api/home-assistant/media', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Speaker did not answer');
  return await response.json() as Record<string, unknown>;
}
export async function sendMedia(command: MediaCommand): Promise<DashboardState> {
  const result = await mediaRequest(command) as DashboardState;
  if (result.entity_id !== command.entity_id || typeof result.state !== 'string' || !Array.isArray(result.media?.can)) throw new Error('Invalid answer');
  return { entity_id: result.entity_id, state: result.state, controllable: true, media: result.media };
}
export async function browseMedia(entity_id: string, parent?: MediaItem): Promise<MediaItem[]> {
  const result = await mediaRequest({ entity_id, action: 'browse', ...(parent ? { type: parent.type, id: parent.id } : {}) });
  if (!Array.isArray(result.items)) throw new Error('Invalid answer');
  return result.items as MediaItem[];
}
