import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMediaControl, handleMediaCover, mediaInfo } from './home-assistant-media.ts';
import { handleHomeAssistantStates } from './home-assistant.ts';

const box = 'media_player.box', identity = async () => 'user@example.test';
const config = { APP_CONTROL_ORIGIN: 'https://app.example', HA_TRUSTED_ORIGIN: 'http://ha.internal', HA_ENABLED: 'true', HA_URL: 'http://ha.internal', HA_TOKEN: 'test-token', HA_ALLOWED_ENTITIES: `light.a,${box},media_player.readonly`, HA_CONTROL_LIGHTS: 'light.a', HA_CONTROL_MEDIA: box, HA_CONTROL_USERS: 'user@example.test' };
const req = (body, origin = 'https://app.example') => new Request('https://app.example/api/home-assistant/media', { method: 'POST', headers: { origin, host: 'app.example', 'content-type': 'application/json' }, body: JSON.stringify(body) });
const state = (value, attributes = {}) => Response.json({ entity_id: box, state: value, attributes });

test('media attributes are reduced and never expose the picture token', () => {
  const info = mediaInfo({ supported_features: 1 | 4 | 32 | 512 | 16384 | 131072, volume_level: .256, media_title: ' Lied ', media_artist: 'Band', entity_picture: '/api/media_player_proxy/x?token=geheim', other: 'x' });
  assert.deepEqual({ ...info, cover: undefined }, { title: 'Lied', artist: 'Band', volume: 26, can: ['pause', 'volume', 'next', 'play', 'browse'], cover: undefined });
  assert.match(info.cover, /^[a-z0-9]{1,7}$/); assert.equal(JSON.stringify(info).includes('geheim'), false);
  assert.deepEqual(mediaInfo({ volume_level: 3, supported_features: 'x' }), { can: [] });
});
test('commands use the matching service and return the reported state', async () => {
  const calls = [], fetch = async (url, init) => { calls.push([url, init.body && JSON.parse(init.body)]); return init.method === 'POST' ? Response.json([]) : state('playing', { volume_level: .3 }); };
  const answer = await handleMediaControl(req({ entity_id: box, action: 'volume', volume: 30 }), { ...config, HA_VPC: { fetch } }, identity);
  assert.deepEqual(await answer.json(), { entity_id: box, state: 'playing', media: { volume: 30, can: [] } });
  assert.deepEqual(calls[0], ['http://ha.internal/api/services/media_player/volume_set', { entity_id: box, volume_level: .3 }]);
  calls.length = 0; await handleMediaControl(req({ entity_id: box, action: 'start', type: 'music', id: '1' }), { ...config, HA_VPC: { fetch } }, identity);
  assert.deepEqual(calls[0], ['http://ha.internal/api/services/media_player/play_media', { entity_id: box, media_content_type: 'music', media_content_id: '1' }]);
});
test('unreleased speakers, foreign origins, web addresses and malformed commands never reach HA', async () => {
  let calls = 0; const binding = { fetch: async () => { calls++; throw Error(); } }, start = id => ({ entity_id: box, action: 'start', type: 'music', id });
  for (const [request, override, who, status] of [
    [req({ entity_id: box, action: 'play' }), {}, async () => null, 401], [req({ entity_id: box, action: 'play' }, 'https://evil.example'), {}, identity, 403],
    [req({ entity_id: box, action: 'play' }), {}, async () => 'other@example.test', 400], [req({ entity_id: box, action: 'play' }), { HA_CONTROL_MEDIA: undefined }, identity, 400], [req({ entity_id: box, action: 'play' }), { HA_VPC: undefined }, identity, 503],
    ...[{ entity_id: 'media_player.readonly', action: 'play' }, { entity_id: 'light.a', action: 'play' }, { entity_id: box, action: 'turn_off' }, { entity_id: box, action: 'constructor' }, { entity_id: box, action: 'volume' }, { entity_id: box, action: 'volume', volume: 101 }, { entity_id: box, action: 'play', volume: 3 }, { entity_id: box, action: 'play', extra: 1 }, { entity_id: box, action: 'start' }, start(''), start('https://evil.example/a.mp3'), start(' file:///x'), start('x'.repeat(2001)), { entity_id: box, action: 'pause', type: 'a', id: 'b' }].map(body => [req(body), {}, identity, 400]),
  ]) { const response = await handleMediaControl(request, { ...config, HA_VPC: binding, ...override }, who); assert.equal(response.status, status); }
  assert.equal(calls, 0);
});
test('browsing returns only usable entries, failures stay generic', async () => {
  const fetch = async () => Response.json({ service_response: { [box]: { children: [{ title: 'Preset 1', media_content_type: 'music', media_content_id: '1', can_play: true, can_expand: false, thumbnail: 'x' }, { title: 'Leer', media_content_type: 'music', media_content_id: '2' }, null] } } });
  assert.deepEqual(await (await handleMediaControl(req({ entity_id: box, action: 'browse' }), { ...config, HA_VPC: { fetch } }, identity)).json(), { items: [{ title: 'Preset 1', type: 'music', id: '1', play: true, expand: false }] });
  for (const bad of [async () => Response.json({}), async () => { throw Error('test-token'); }, async () => new Response(null, { status: 302 })]) { const response = await handleMediaControl(req({ entity_id: box, action: 'browse' }), { ...config, HA_VPC: { fetch: bad } }, identity); assert.equal(response.status, 502); assert.equal((await response.text()).includes('test-token'), false); }
});
test('the library of Music Assistant starts with playlists and long lists stay complete', async () => {
  const browse = (body, children) => handleMediaControl(req({ entity_id: box, action: 'browse', ...body }), { ...config, HA_VPC: { fetch: async () => Response.json({ service_response: { [box]: { children } } }) } }, identity).then(response => response.json());
  const entry = (title, media_content_type, media_content_id) => ({ title, media_content_type, media_content_id, can_play: false, can_expand: true });
  const { items } = await browse({}, [entry('Eigene Medien', 'app', 'media-source://x'), entry('Artists', 'music_assistant', 'artists'), entry('Playlists', 'music_assistant', 'playlists')]);
  assert.deepEqual(items.map(item => item.title), ['Playlists', 'Interpreten'], 'folders of Home Assistant are left out');
  const long = await browse({ type: 'music_assistant', id: 'playlists' }, Array.from({ length: 450 }, (_, i) => entry(`P${i}`, 'playlist', `library://playlist/${i}`)));
  assert.deepEqual([long.items.length, long.items[0].title, long.items[449].title], [450, 'P0', 'P449']);
});
test('covers come only from readable speakers and only as images', async () => {
  const get = entity => new Request(`https://app.example/api/home-assistant/media?entity=${entity}`), image = async url => { assert.equal(url, `http://ha.internal/api/media_player_proxy/${box}`); return new Response('bild', { headers: { 'content-type': 'image/jpeg' } }); };
  const good = await handleMediaCover(get(box), { ...config, HA_VPC: { fetch: image } }, identity); assert.equal(good.status, 200); assert.equal(good.headers.get('content-type'), 'image/jpeg'); assert.equal(good.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await handleMediaCover(get(box), { ...config, HA_VPC: { fetch: image } }, async () => null)).status, 401);
  for (const entity of ['media_player.other', 'light.a', '../states']) assert.equal((await handleMediaCover(get(entity), { ...config, HA_VPC: { fetch: image } }, identity)).status, 404);
  assert.equal((await handleMediaCover(get(box), { ...config, HA_VPC: { fetch: async () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } }) } }, identity)).status, 404);
});
test('states mark only released speakers as controllable', async () => {
  const response = await handleHomeAssistantStates(new Request('https://app.example/x'), { ...config, HA_VPC: { fetch: async url => Response.json({ entity_id: url.split('/').at(-1), state: 'idle', attributes: {} }) } }, identity);
  assert.deepEqual((await response.json()).states.map(item => [item.controllable ?? false, !!item.media]), [[true, false], [true, true], [false, true]]);
});
