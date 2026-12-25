import { commentAuthorForEmail } from './household-identity.ts';
import type { MediaItem } from './home-assistant-media.ts';

// HA_MUSIC_ASSISTANT is the config entry of the integration, HA_MUSIC_USERS maps household names to
// users of Music Assistant, e.g. {"Name":"user"}. Without them the library works, but not per person.
export type MusicConfig = { HA_MUSIC_ASSISTANT?: string; HA_MUSIC_USERS?: string; NEST_COMMENT_AUTHORS?: string };
export type MusicAnswer = { items: MediaItem[]; me: string | null; people: string[]; missing: string[] };
type Call = (path: string, method: string, body?: unknown, patience?: number) => Promise<Response>;

const headers = { 'Cache-Control': 'no-store' };
const kinds: Record<string, string> = { playlist: 'playlists', track: 'tracks', album: 'albums', artist: 'artists', radio: 'radio' };
const order = ['artist', 'track', 'album', 'playlist', 'radio'];
const text = (value: unknown, length = 200) => typeof value === 'string' && value.trim() ? value.trim().slice(0, length) : undefined;

export function musicPeople(config: MusicConfig): Record<string, string> {
  try {
    const data: unknown = JSON.parse(config.HA_MUSIC_USERS ?? '');
    if (!config.HA_MUSIC_ASSISTANT?.trim() || !data || typeof data !== 'object' || Array.isArray(data)) return {};
    const entries = Object.entries(data);
    return entries.length <= 10 && entries.every(([name, user]) => name.trim() && typeof user === 'string' && user.trim()) ? Object.fromEntries(entries) : {};
  } catch { return {}; }
}

// Covers load straight from Spotify's image servers; addresses inside the home are never passed on.
export function coverAddress(value: unknown): string | undefined {
  try {
    const url = new URL(typeof value === 'string' && value.length < 1000 ? value : '');
    return url.protocol === 'https:' && !url.username && !url.port && /(^|\.)(scdn\.co|spotifycdn\.com)$/.test(url.hostname) ? url.href : undefined;
  } catch { return undefined; }
}

function massItem(value: unknown): MediaItem[] {
  if (!value || typeof value !== 'object') return [];
  const item = value as Record<string, unknown>, title = text(item.name), id = text(item.uri, 2000), kind = item.media_type;
  if (!title || !id || typeof kind !== 'string' || !Object.hasOwn(kinds, kind)) return [];
  const artist = Array.isArray(item.artists) ? text(item.artists.map(entry => text(entry?.name)).filter(Boolean).join(', ')) : undefined, image = coverAddress(item.image);
  return [{ title, type: 'music', id, kind, play: true, expand: kind !== 'track' && kind !== 'radio', ...(artist ? { artist } : {}), ...(image ? { image } : {}) }];
}

// Entries of the generic media browser carry the kind as their class or in the address.
function browsedItem(value: unknown, fallback?: string): MediaItem[] {
  if (!value || typeof value !== 'object') return [];
  const item = value as Record<string, unknown>, id = text(item.media_content_id, 2000), title = text(item.title);
  if (!id || !title || id.startsWith('media-source://') || item.can_play !== true) return [];
  const kind = fallback ?? id.match(/(?::\/\/|:)(playlist|track|album|artist|radio)[/:]/)?.[1], image = coverAddress(item.thumbnail);
  if (!kind) return [];
  return [{ title, type: text(item.media_content_type) ?? 'music', id, kind, play: true, expand: item.can_expand === true, ...(image ? { image } : {}) }];
}

export async function handleMusicRequest({ entity, kind, query }: { entity: string; kind: unknown; query: unknown }, config: MusicConfig, user: string, call: Call): Promise<Response> {
  const search = typeof query === 'string' ? query.trim() : null;
  if (search === null ? typeof kind !== 'string' || !Object.hasOwn(kinds, kind) : search.length < 2 || search.length > 100) return Response.json({ error: 'Ungültige Anfrage.' }, { status: 400, headers });
  const service = async (path: string, body: object) => {
    const response = await call(`/api/services/${path}?return_response`, 'POST', body, 50000);
    if (!response.ok) throw new Error();
    return (await response.json() as { service_response?: Record<string, unknown> })?.service_response ?? {};
  };
  const respond = (items: MediaItem[], me: string | null = null, people: string[] = [], missing: string[] = []) => Response.json({ items, me, people, missing } satisfies MusicAnswer, { headers });
  const entry = config.HA_MUSIC_ASSISTANT?.trim();

  if (!entry) {
    const answer = await service(`media_player/${search === null ? 'browse_media' : 'search_media'}`, { entity_id: entity, ...(search === null ? { media_content_type: 'music_assistant', media_content_id: kinds[kind as string] } : { search_query: search }) });
    const result = answer[entity] as { children?: unknown; result?: unknown } | undefined, list = search === null ? result?.children : result?.result;
    if (!Array.isArray(list)) throw new Error();
    return respond(list.slice(0, 500).flatMap(item => browsedItem(item, search === null ? kind as string : undefined)));
  }

  const read = async (username: string | undefined, own: boolean): Promise<MediaItem[]> => {
    const person = username ? { username } : {};
    if (search === null) {
      const answer = await service('music_assistant/get_library', { config_entry_id: entry, media_type: kind, limit: 500, order_by: 'sort_name', ...person });
      if (!Array.isArray(answer.items)) throw new Error();
      return answer.items.slice(0, 500).flatMap(massItem);
    }
    // The catalogue is the same for everyone; of the others only their own library matters.
    const answer = await service('music_assistant/search', { config_entry_id: entry, name: search, media_type: Object.keys(kinds), limit: 10, ...(own ? {} : { library_only: true }), ...person });
    return order.flatMap(type => { const list = answer[kinds[type]]; return Array.isArray(list) ? list.slice(0, 20).flatMap(massItem) : []; });
  };

  const people = musicPeople(config), author = commentAuthorForEmail(user, config.NEST_COMMENT_AUTHORS), me = author && Object.hasOwn(people, author) ? author : null;
  const names = Object.keys(people).sort((a, b) => Number(b === me) - Number(a === me));
  if (!names.length) return respond(await read(undefined, true));
  const lists = await Promise.allSettled(names.map((name, index) => read(people[name], index === 0)));
  // Unknown user names must not take the music away; it then appears without owners.
  if (lists.every(list => list.status === 'rejected')) return respond(await read(undefined, true), null, [], names);
  const merged = new Map<string, MediaItem>();
  lists.forEach((list, index) => { if (list.status === 'fulfilled') for (const item of list.value) { const known = merged.get(item.id); if (known) known.owners!.push(names[index]); else merged.set(item.id, { ...item, owners: [names[index]] }); } });
  return respond([...merged.values()], me, names, names.filter((_, index) => lists[index].status === 'rejected'));
}
