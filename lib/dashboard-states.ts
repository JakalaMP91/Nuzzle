import { lampEntity } from './dashboard-anchors.ts';
import type { MediaInfo, MediaItem } from './home-assistant-media.ts';
import type { Weather } from './weather.ts';
import type { MusicAnswer } from './home-assistant-music.ts';

export type DashboardState = { media?: MediaInfo; weather?: Weather; options?: string[]; entity_id: string; state: string; controllable?: boolean; can_dim?: boolean; brightness?: number };

export async function readDashboardStates(fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<DashboardState[]> {
  const response = await fetcher('/api/home-assistant/states', { method: 'GET', cache: 'no-store', signal });
  if (!response.ok) throw new Error('Home Assistant ist nicht verfügbar. Anmeldung und Einrichtung prüfen.');
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || !('states' in body) || !Array.isArray(body.states) ||
    !body.states.every((entry: unknown) => entry && typeof entry === 'object' && 'entity_id' in entry && typeof entry.entity_id === 'string' && 'state' in entry && typeof entry.state === 'string')) {
    throw new Error('Ungültige Antwort von Home Assistant.');
  }
  return body.states.map(({ entity_id, state, controllable, can_dim, brightness, media, options, weather }: DashboardState) => ({ entity_id, state, ...(entity_id.startsWith('weather.') && typeof weather?.temperature === 'number' ? { weather } : {}), ...(controllable === true && (lampEntity.test(entity_id) || /^(media_player|select|button)\./.test(entity_id)) ? { controllable: true } : {}), ...(can_dim === true && entity_id.startsWith('light.') ? { can_dim: true } : {}), ...(entity_id.startsWith('light.') && Number.isInteger(brightness) && brightness! >= 1 && brightness! <= 255 ? {brightness} : {}), ...(entity_id.startsWith('media_player.') && Array.isArray(media?.can) ? {media} : {}), ...(entity_id.startsWith('select.') && Array.isArray(options) ? {options: options.filter(option => typeof option === 'string')} : {}) }));
}

export type CoffeeCommand = { machine: string } & ({ action: 'mode'; mode: string } | { action: 'profile'; profile: string } | { action: 'start'; mode: string; profile?: string } | { action: 'stop' });
// Resolves to null once the machine confirmed, otherwise to the message to show.
export async function sendCoffee(command: CoffeeCommand): Promise<string | null> {
  try {
    const response = await fetch('/api/home-assistant/coffee', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(45000) });
    const body = await response.json() as { done?: unknown; error?: unknown };
    if (response.ok && body.done === true) return null;
    if (typeof body.error === 'string') return body.error;
  } catch { /* unknown outcome, reported below */ }
  return command.action === 'stop' ? 'Stopp nicht bestätigt. Bitte sofort an der Maschine stoppen.' : 'Nicht bestätigt; möglicherweise ausgeführt. Bitte an der Maschine prüfen.';
}

export type MediaCommand = { entity_id: string; action: 'play' | 'pause' | 'next' | 'previous' } | { entity_id: string; action: 'volume'; volume: number } | { entity_id: string; action: 'shuffle'; shuffle: boolean } | { entity_id: string; action: 'start'; type: string; id: string; shuffle?: boolean; owner?: string; radio?: true; within?: string } | { entity_id: string; action: 'take'; from: string };
async function mediaRequest(body: object): Promise<Record<string, unknown>> {
  const response = await fetch('/api/home-assistant/media', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(58000) });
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
export async function readMusic(entity_id: string, wanted: { kind: string } | { query: string }): Promise<MusicAnswer> {
  const result = await mediaRequest({ entity_id, action: 'query' in wanted ? 'search' : 'library', ...wanted }) as MusicAnswer;
  if (!Array.isArray(result.items) || !Array.isArray(result.people) || !Array.isArray(result.missing)) throw new Error('Invalid answer');
  return result;
}
