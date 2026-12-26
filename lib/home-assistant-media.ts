import { coverAddress, handleMusicRequest, musicPeople, type MusicConfig } from './home-assistant-music.ts';
import { controlPermissions, guardControl, readControlBody, trustedHaOrigin, type LightConfig } from './home-assistant-control.ts';

export type MediaInfo = { title?: string; artist?: string; source?: string; volume?: number; shuffle?: boolean; cover?: string; can: string[] };
export type MediaItem = { title: string; type: string; id: string; play: boolean; expand: boolean; artist?: string; kind?: string; image?: string; owners?: string[] };
export type MediaConfig = LightConfig & MusicConfig & { HA_CONTROL_MEDIA?: string };
type Identity = (request: Request) => Promise<string | null>;

const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
const player = /^media_player\.[a-z0-9_]+$/;
// Bits of Home Assistant's MediaPlayerEntityFeature.
const features: [string, number][] = [['pause', 1], ['volume', 4], ['previous', 16], ['next', 32], ['play', 16384], ['shuffle', 32768]];
const services: Record<string, string> = { play: 'media_play', pause: 'media_pause', next: 'media_next_track', previous: 'media_previous_track', volume: 'volume_set', shuffle: 'shuffle_set', start: 'play_media', take: 'transfer_queue' };
const address = /^\s*(https?|ftp|rtsp|rtmp|file|data):/i;
// Music Assistant lists its library in English and alphabetically; playlists are what people look for here.
const library: Record<string, string> = { playlists: 'Playlists', albums: 'Alben', artists: 'Interpreten', tracks: 'Titel', radio: 'Radiosender', podcasts: 'Podcasts', audiobooks: 'Hörbücher' };
const libraryOrder = Object.keys(library);
const short = (value: unknown, length = 200) => typeof value === 'string' && value.trim() ? value.trim().slice(0, length) : undefined;

// Music Assistant may have to queue for Spotify's shared allowance before it can list or start a playlist.
export const musicPatience = 50000;

export const mediaPermissions = (config: MediaConfig, user: string | null) => controlPermissions(config, user, config.HA_CONTROL_MEDIA, player);

export function mediaInfo(attributes: Record<string, unknown>): MediaInfo {
  const flags = Number.isSafeInteger(attributes.supported_features) ? attributes.supported_features as number : 0;
  const level = attributes.volume_level, picture = short(attributes.entity_picture, 4000);
  // The picture address holds an access token; only a short fingerprint leaves the server.
  let print = 5381; for (const char of `${picture}|${attributes.media_title}|${attributes.media_artist}`) print = (print * 33 ^ char.charCodeAt(0)) >>> 0;
  const can = features.filter(([, bit]) => (flags & bit) !== 0).map(([name]) => name);
  if ((flags & 131072) && (flags & 512)) can.push('browse');
  // Only players of Music Assistant carry this attribute; they get the library with search.
  if (can.includes('browse') && 'mass_player_type' in attributes) can.push('library');
  // Something from its own library is lined up, so another speaker can take it over.
  if (can.includes('library') && short(attributes.active_queue)) can.push('queue');
  const title = short(attributes.media_title), artist = short(attributes.media_artist) ?? short(attributes.media_album_artist), source = short(attributes.app_name, 60) ?? short(attributes.source, 60);
  // Started past the library, for example straight from the Spotify app: there is no queue, but the title can be found again.
  if (can.includes('library') && !can.includes('queue') && title && short(attributes.media_artist)) can.push('title');
  return { ...(title ? { title } : {}), ...(artist ? { artist } : {}), ...(source ? { source } : {}), ...(typeof level === 'number' && level >= 0 && level <= 1 ? { volume: Math.round(level * 100) } : {}), ...(typeof attributes.shuffle === 'boolean' ? { shuffle: attributes.shuffle } : {}), ...(picture ? { cover: print.toString(36) } : {}), can };
}

export async function handleMediaControl(request: Request, config: MediaConfig, identity: Identity): Promise<Response> {
  const guard = await guardControl(request, config, identity);
  if (guard instanceof Response) return guard;
  const data = await readControlBody(request, 6000);
  if (!data) return fail(400, 'Ungültige Anfrage.');
  const { entity_id: entity, action, volume, type, id, shuffle, owner, kind, query, radio, within, from } = data, item = 'type' in data || 'id' in data;
  const text = (value: unknown) => typeof value === 'string' && value.length <= 2000;
  if (Object.keys(data).some(key => !['entity_id', 'action', 'volume', 'type', 'id', 'shuffle', 'owner', 'kind', 'query', 'radio', 'within', 'from'].includes(key)) || typeof entity !== 'string' || !mediaPermissions(config, guard.user).includes(entity) || typeof action !== 'string' || !(['browse', 'library', 'search'].includes(action) || Object.hasOwn(services, action)) ||
    ('kind' in data) !== (action === 'library') || ('query' in data) !== (action === 'search') || (action === 'shuffle' && !('shuffle' in data)) || ('shuffle' in data && (typeof shuffle !== 'boolean' || (action !== 'shuffle' && action !== 'start'))) ||
    ('owner' in data && (action !== 'start' || typeof owner !== 'string' || !Object.hasOwn(musicPeople(config), owner))) ||
    ('radio' in data && (action !== 'start' || radio !== true)) || ('within' in data && (action !== 'start' || !text(within) || !/^[a-z0-9_-]+:\/\/(playlist|album)\//i.test(within as string) || address.test(within as string))) ||
    // Only speakers this person may control can hand over their music.
    ('from' in data) !== (action === 'take') || (action === 'take' && (typeof from !== 'string' || from === entity || !mediaPermissions(config, guard.user).includes(from))) ||
    ('volume' in data) !== (action === 'volume') || ('volume' in data && (!Number.isInteger(volume) || (volume as number) < 0 || (volume as number) > 100)) ||
    (item && action !== 'browse' && action !== 'start') || (action === 'start' && !item) ||
    // Speakers only play what Home Assistant offers, never a free web address.
    (item && (!text(type) || !type || !text(id) || (action === 'start' && !id) || address.test(id as string)))) return fail(400, 'Ungültige Anfrage.');

  const call = (path: string, method: string, body?: unknown, patience = 10000) => config.HA_VPC!.fetch(new URL(path, guard.origin).toString(), { method, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(patience), headers: { Authorization: `Bearer ${config.HA_TOKEN}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const content = item ? { media_content_type: type, media_content_id: id } : {};
  try {
    if (action === 'library' || action === 'search') return await handleMusicRequest({ entity, kind, query }, config, guard.user, call);
    if (action === 'browse') {
      const response = await call('/api/services/media_player/browse_media?return_response', 'POST', { entity_id: entity, ...content }, musicPatience);
      if (!response.ok) throw new Error();
      const answer = await response.json() as { service_response?: Record<string, { children?: unknown }> }, children = answer?.service_response?.[entity]?.children;
      if (!Array.isArray(children)) throw new Error();
      const items: MediaItem[] = children.slice(0, 500).flatMap(child => {
        const title = short(child?.title), kind = child?.media_content_type, key = child?.media_content_id;
        // Home Assistant's own folders (camera, uploads, speech) are no music.
        return title && text(kind) && kind && text(key) && !key.startsWith('media-source://') && (child.can_play === true || child.can_expand === true) ? [{ title: kind === 'music_assistant' && Object.hasOwn(library, key) ? library[key] : title, type: kind, id: key, play: child.can_play === true, expand: child.can_expand === true, ...(coverAddress(child.thumbnail) ? { image: coverAddress(child.thumbnail) } : {}) }] : [];
      });
      const rank = (item: MediaItem) => item.type === 'music_assistant' && libraryOrder.includes(item.id) ? libraryOrder.indexOf(item.id) : libraryOrder.length;
      if (!item) items.sort((a, b) => rank(a) - rank(b));
      return Response.json({ items }, { headers });
    }
    let response: Response;
    if (action === 'take') response = await takeOver(entity, from as string, call);
    else if (action === 'start' && ['shuffle', 'owner', 'radio', 'within'].some(key => key in data)) {
      const play = (extra: object, media = id) => call('/api/services/music_assistant/play_media', 'POST', { entity_id: entity, media_id: media, enqueue: 'replace', ...(typeof owner === 'string' ? { username: musicPeople(config)[owner] } : {}), ...extra }, musicPatience);
      // A title from a list goes on with the rest of that list; if it is not found there, it plays alone.
      const listed = 'within' in data ? await play({ start_item: id, ...('shuffle' in data ? { shuffle } : {}) }, within) : null;
      response = listed?.ok ? listed : await play('shuffle' in data ? { shuffle } : {});
      // Before 2026.12 the order cannot be part of the start; Home Assistant then rejects it without playing.
      if (response.status === 400 && 'shuffle' in data) { await call('/api/services/media_player/shuffle_set', 'POST', { entity_id: entity, shuffle }); response = await play({}); }
      // The wanted title already plays; similar ones line up behind it. Home Assistant finishes this even after our answer,
      // and without it the title still plays.
      if (response.ok && radio && !listed?.ok) void play({ enqueue: 'add', radio_mode: true }).catch(() => undefined);
    } else response = await call(`/api/services/media_player/${services[action]}`, 'POST', { entity_id: entity, ...content, ...(action === 'volume' ? { volume_level: (volume as number) / 100 } : {}), ...(action === 'shuffle' ? { shuffle } : {}) }, action === 'start' ? musicPatience : 10000);
    if (!response.ok) throw new Error();
    // The answer always carries the state Home Assistant reports, even if it has not caught up yet.
    for (const delay of [300, 700, 1200]) {
      await new Promise(resolve => setTimeout(resolve, delay));
      const read = await call(`/api/states/${entity}`, 'GET');
      if (!read.ok) throw new Error();
      const body = await read.json() as { entity_id?: unknown; state?: unknown; attributes?: Record<string, unknown> };
      if (body?.entity_id !== entity || typeof body.state !== 'string') throw new Error();
      const media = mediaInfo(body.attributes ?? {});
      const reached = action === 'play' || action === 'start' || action === 'take' ? body.state === 'playing' : action === 'pause' ? body.state !== 'playing' && body.state !== 'buffering' : action === 'volume' ? media.volume === volume : action === 'shuffle' ? media.shuffle === shuffle : true;
      if (reached || delay === 1200) return Response.json({ entity_id: entity, state: body.state.slice(0, 255), media }, { headers });
    }
    throw new Error();
  } catch { return fail(502, 'Der Lautsprecher hat nicht geantwortet.'); }
}

type Call = (path: string, method: string, body?: unknown, patience?: number) => Promise<Response>;
/** Moves the queue; music without one goes on with the same title at the same place, and only then the other speaker stops. */
async function takeOver(entity: string, from: string, call: Call): Promise<Response> {
  const read = await call(`/api/states/${from}`, 'GET');
  if (!read.ok) throw new Error();
  const { attributes = {} } = await read.json() as { attributes?: Record<string, unknown> }, title = short(attributes.media_title), artist = short(attributes.media_artist);
  if (short(attributes.active_queue)) return call('/api/services/music_assistant/transfer_queue', 'POST', { entity_id: entity, source_player: from, auto_play: true }, musicPatience);
  if (!title || !artist) throw new Error();
  const play = (extra: object) => call('/api/services/music_assistant/play_media', 'POST', { entity_id: entity, media_id: title, artist, media_type: 'track', ...extra }, musicPatience);
  const response = await play({ enqueue: 'replace' });
  if (!response.ok) return response;
  const since = Date.parse(String(attributes.media_position_updated_at)), place = Number(attributes.media_position) + (Date.now() - since) / 1000, length = Number(attributes.media_duration);
  if (place > 5 && place < length - 10) await call('/api/services/media_player/media_seek', 'POST', { entity_id: entity, seek_position: Math.round(place) }).catch(() => undefined);
  await call('/api/services/media_player/media_pause', 'POST', { entity_id: from }).catch(() => undefined);
  void play({ enqueue: 'add', radio_mode: true }).catch(() => undefined);
  return response;
}

// Covers are fetched by the server, so neither token nor address reaches the browser.
export async function handleMediaCover(request: Request, config: MediaConfig, identity: Identity): Promise<Response> {
  if (!await identity(request)) return fail(401, 'Nicht angemeldet oder kein Zugriff.');
  const entity = new URL(request.url).searchParams.get('entity') ?? '', origin = trustedHaOrigin(config);
  if (!origin || config.HA_ENABLED !== 'true' || !config.HA_TOKEN?.trim() || typeof config.HA_VPC?.fetch !== 'function') return fail(503, 'Home Assistant ist nicht eingerichtet.');
  if (!player.test(entity) || !(config.HA_ALLOWED_ENTITIES ?? '').split(',').map(value => value.trim()).includes(entity)) return fail(404, 'Kein Cover.');
  try {
    const response = await config.HA_VPC.fetch(new URL(`/api/media_player_proxy/${entity}`, origin).toString(), { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${config.HA_TOKEN}` } });
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    if (!response.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(type) || Number(response.headers.get('content-length') ?? 0) > 5_000_000) return fail(404, 'Kein Cover.');
    const bytes = await response.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 5_000_000) return fail(404, 'Kein Cover.');
    return new Response(bytes, { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
  } catch { return fail(502, 'Kein Cover.'); }
}
