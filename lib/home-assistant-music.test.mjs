import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMediaControl, mediaInfo } from './home-assistant-media.ts';
import { coverAddress, musicPeople } from './home-assistant-music.ts';

const box = 'media_player.box', mail = 'own@example.test', cover = 'https://i.scdn.co/image/abc';
const config = { APP_CONTROL_ORIGIN: 'https://app.example', HA_TRUSTED_ORIGIN: 'http://ha.internal', HA_ENABLED: 'true', HA_URL: 'http://ha.internal', HA_TOKEN: 'test-token', HA_ALLOWED_ENTITIES: box, HA_CONTROL_MEDIA: box, HA_CONTROL_USERS: mail };
const authors = { [mail]: 'PersonB' }, shared = { ...config, HA_MUSIC_ASSISTANT: 'entry1', HA_MUSIC_USERS: '{"PersonA":"ma_b","PersonB":"ma_m"}', NEST_COMMENT_AUTHORS: JSON.stringify(authors) };
const item = (uri, name, extra = {}) => ({ media_type: 'playlist', uri, name, version: '', image: cover, ...extra });
function run(body, settings, answer) {
  const calls = [], fetch = async (url, init) => { const sent = init.body && JSON.parse(init.body); calls.push([url.replace('http://ha.internal/api/', ''), sent]); return answer(url, sent, init); };
  const request = new Request('https://app.example/api/home-assistant/media', { method: 'POST', headers: { origin: 'https://app.example', host: 'app.example', 'content-type': 'application/json' }, body: JSON.stringify({ entity_id: box, ...body }) });
  return handleMediaControl(request, { ...settings, HA_VPC: { fetch } }, async () => mail).then(async response => ({ status: response.status, body: await response.json(), calls }));
}
const reply = value => Response.json({ service_response: value });
const playing = () => Response.json({ entity_id: box, state: 'playing', attributes: { shuffle: true } });

test('only players of Music Assistant offer the library', () => {
  const flags = { supported_features: 512 | 131072 | 32768, shuffle: false };
  assert.deepEqual(mediaInfo(flags), { shuffle: false, can: ['shuffle', 'browse'] });
  assert.deepEqual(mediaInfo({ ...flags, mass_player_type: 'player' }).can, ['shuffle', 'browse', 'library']);
});
test('libraries of both people are merged, own entries first and marked by owner', async () => {
  const lists = { ma_m: [item('library://playlist/1', 'Meine'), item('library://playlist/3', 'Beide')], ma_b: [item('library://playlist/2', 'Andere', { image: 'http://192.0.2.1/x' }), item('library://playlist/3', 'Beide')] };
  const { body, calls } = await run({ action: 'library', kind: 'playlist' }, shared, (url, sent) => reply({ items: lists[sent.username] }));
  assert.deepEqual([body.me, body.people, body.missing], ['PersonB', ['PersonB', 'PersonA'], []]);
  assert.deepEqual(body.items.map(entry => [entry.title, entry.owners, entry.image]), [['Meine', ['PersonB'], cover], ['Beide', ['PersonB', 'PersonA'], cover], ['Andere', ['PersonA'], undefined]]);
  assert.equal(JSON.stringify(body).includes('ma_b'), false);
  assert.deepEqual(calls[0], ['services/music_assistant/get_library?return_response', { config_entry_id: 'entry1', media_type: 'playlist', limit: 500, order_by: 'sort_name', username: 'ma_m' }]);
});
test('one unavailable account does not hide the other', async () => {
  const { status, body } = await run({ action: 'library', kind: 'playlist' }, shared, (url, sent) => sent.username === 'ma_b' ? new Response(null, { status: 400 }) : reply({ items: [item('library://playlist/1', 'Meine')] }));
  assert.deepEqual([status, body.items.length, body.missing], [200, 1, ['PersonA']]);
  const unknown = await run({ action: 'library', kind: 'playlist' }, shared, (url, sent) => sent.username ? new Response(null, { status: 400 }) : reply({ items: [item('library://playlist/1', 'Alle')] }));
  assert.deepEqual([unknown.status, unknown.body.items[0].owners, unknown.body.people, unknown.body.missing], [200, undefined, [], ['PersonB', 'PersonA']]);
  assert.equal((await run({ action: 'library', kind: 'playlist' }, shared, () => new Response(null, { status: 500 }))).status, 502);
});
test('search uses the own account and only the library of the other person', async () => {
  const { body, calls } = await run({ action: 'search', query: ' abba ' }, shared, (url, sent) => reply(sent.username === 'ma_m' ? { artists: [item('spotify://artist/1', 'ABBA', { media_type: 'artist' })], tracks: [item('spotify://track/1', 'Waterloo', { media_type: 'track', artists: [{ name: 'ABBA' }] })] } : { playlists: [item('library://playlist/2', 'ABBA Mix')], podcasts: [item('x://podcast/1', 'Nein', { media_type: 'podcast' })] }));
  assert.deepEqual(calls.map(([, sent]) => [sent.name, sent.username, sent.library_only]), [['abba', 'ma_m', undefined], ['abba', 'ma_b', true]]);
  assert.deepEqual(body.items.map(entry => [entry.kind, entry.title, entry.artist, entry.expand]), [['artist', 'ABBA', undefined, true], ['track', 'Waterloo', 'ABBA', false], ['playlist', 'ABBA Mix', undefined, true]]);
});
test('without a configured integration the media browser answers', async () => {
  const child = { title: 'P', media_content_type: 'music', media_content_id: 'library://playlist/1', can_play: true, can_expand: true };
  const library = await run({ action: 'library', kind: 'playlist' }, config, () => reply({ [box]: { children: [child, { ...child, media_content_id: 'media-source://camera' }] } }));
  assert.deepEqual(library.calls[0], ['services/media_player/browse_media?return_response', { entity_id: box, media_content_type: 'music_assistant', media_content_id: 'playlists' }]);
  assert.deepEqual(library.body, { items: [{ title: 'P', type: 'music', id: 'library://playlist/1', kind: 'playlist', play: true, expand: true }], me: null, people: [], missing: [] });
  const search = await run({ action: 'search', query: 'abc' }, config, () => reply({ [box]: { result: [child, { ...child, media_content_id: 'spotify--x://track/9', can_expand: false }] } }));
  assert.deepEqual([search.calls[0][0], search.body.items.map(entry => entry.kind)], ['services/media_player/search_media?return_response', ['playlist', 'track']]);
});
test('music starts in the chosen order with the account of its owner', async () => {
  const start = { action: 'start', type: 'music', id: 'library://playlist/2', shuffle: true, owner: 'PersonA' };
  const now = await run(start, shared, (url, sent, init) => init.method === 'GET' ? playing() : Response.json([]));
  assert.deepEqual(now.calls[0], ['services/music_assistant/play_media', { entity_id: box, media_id: 'library://playlist/2', enqueue: 'replace', username: 'ma_b', shuffle: true }]);
  const older = await run(start, shared, (url, sent, init) => init.method === 'GET' ? playing() : url.endsWith('play_media') && 'shuffle' in sent ? new Response(null, { status: 400 }) : Response.json([]));
  assert.deepEqual([older.status, older.calls.slice(0, 3).map(([path]) => path.split('/').at(-1))], [200, ['play_media', 'shuffle_set', 'play_media']]);
  const failed = await run(start, shared, () => new Response(null, { status: 500 })); assert.deepEqual([failed.status, failed.calls.length], [502, 1]);
  const toggle = await run({ action: 'shuffle', shuffle: true }, config, (url, sent, init) => init.method === 'GET' ? playing() : Response.json([]));
  assert.deepEqual([toggle.calls[0], toggle.body.media.shuffle], [['services/media_player/shuffle_set', { entity_id: box, shuffle: true }], true]);
});
test('a single title is followed by similar music, one from a list by the rest of that list', async () => {
  const start = { action: 'start', type: 'music', id: 'library://track/1', shuffle: false, radio: true, owner: 'PersonA' }, sent = ({ calls }) => calls.filter(([path]) => path.endsWith('play_media')).map(([, body]) => body);
  const answer = (url, body, init) => init.method === 'GET' ? playing() : Response.json([]), base = { entity_id: box, enqueue: 'replace', username: 'ma_b' };
  const alone = await run(start, shared, answer);
  assert.deepEqual([alone.status, sent(alone)], [200, [{ ...base, media_id: 'library://track/1', shuffle: false }, { ...base, media_id: 'library://track/1', enqueue: 'add', radio_mode: true }]]);
  const lonely = await run(start, shared, (url, body, init) => { if (body?.radio_mode) throw Error(); return answer(url, body, init); }); assert.equal(lonely.status, 200, 'the title counts, the music after it is an extra');
  const within = 'library://playlist/2', listed = await run({ ...start, within }, shared, answer);
  assert.deepEqual(sent(listed), [{ ...base, media_id: within, start_item: 'library://track/1', shuffle: false }]);
  const lost = await run({ ...start, within }, shared, (url, body, init) => body?.start_item ? new Response(null, { status: 500 }) : answer(url, body, init));
  assert.deepEqual([lost.status, sent(lost).length, sent(lost).at(-1).radio_mode], [200, 3, true]);
});
test('music moves from one released speaker to another', async () => {
  const both = { ...shared, HA_ALLOWED_ENTITIES: `${shared.HA_ALLOWED_ENTITIES},media_player.two`, HA_CONTROL_MEDIA: `${shared.HA_CONTROL_MEDIA},media_player.two` };
  const { status, calls } = await run({ action: 'take', from: 'media_player.two' }, both, (url, body, init) => init.method === 'GET' ? url.includes('two') ? Response.json({ entity_id: 'media_player.two', state: 'playing', attributes: { active_queue: 'q' } }) : playing() : Response.json([]));
  assert.deepEqual([status, calls.find(([, body]) => body)], [200, ['services/music_assistant/transfer_queue', { entity_id: box, source_player: 'media_player.two', auto_play: true }]]);
});
test('music from outside the library goes on with its title, and only then the other speaker stops', async () => {
  const both = { ...shared, HA_ALLOWED_ENTITIES: `${shared.HA_ALLOWED_ENTITIES},media_player.two`, HA_CONTROL_MEDIA: `${shared.HA_CONTROL_MEDIA},media_player.two` }, take = { action: 'take', from: 'media_player.two' };
  const outside = { entity_id: 'media_player.two', state: 'playing', attributes: { media_title: 'Lied', media_artist: 'Band', media_position: 60, media_position_updated_at: new Date().toISOString(), media_duration: 200 } };
  const answer = (url, body, init) => init.method === 'GET' ? url.includes('two') ? Response.json(outside) : playing() : Response.json([]);
  const { status, calls } = await run(take, both, answer), sent = calls.filter(([, body]) => body);
  assert.equal(status, 200); assert.deepEqual(sent.map(([path]) => path.split('/').at(-1)), ['play_media', 'media_seek', 'media_pause', 'play_media']);
  assert.deepEqual(sent[0][1], { entity_id: box, media_id: 'Lied', artist: 'Band', media_type: 'track', enqueue: 'replace' }); assert.ok(Math.abs(sent[1][1].seek_position - 60) < 3); assert.deepEqual(sent[2][1], { entity_id: 'media_player.two' }); assert.equal(sent[3][1].radio_mode, true);
  const lost = await run(take, both, (url, body, init) => body?.media_id ? new Response(null, { status: 500 }) : answer(url, body, init));
  assert.equal(lost.status, 502); assert.equal(lost.calls.some(([path]) => path.endsWith('media_pause')), false, 'nothing found: the music plays on where it was');
});
test('malformed music requests never reach Home Assistant', async () => {
  for (const body of [{ action: 'library' }, { action: 'library', kind: 'constructor' }, { action: 'library', kind: 'podcast' }, { action: 'search', query: 'a' }, { action: 'search', query: 'x'.repeat(101) }, { action: 'search', query: 5 }, { action: 'play', kind: 'track' }, { action: 'shuffle' }, { action: 'shuffle', shuffle: 1 }, { action: 'pause', shuffle: true },
    { action: 'start', type: 'music', id: '1', owner: 'constructor' }, { action: 'start', type: 'music', id: '1', owner: 'ma_b' }, { action: 'play', owner: 'PersonB' }, { action: 'play', radio: true }, { action: 'start', type: 'music', id: '1', radio: false }, { action: 'start', type: 'music', id: '1', within: 'https://x/playlist/1' }, { action: 'start', type: 'music', id: '1', within: 'library://track/1' },
    { action: 'take' }, { action: 'take', from: box }, { action: 'take', from: 'media_player.foreign' }, { action: 'play', from: 'media_player.foreign' }]) {
    const { status, calls } = await run(body, shared, () => { throw Error(); }); assert.deepEqual([status, calls.length], [400, 0], JSON.stringify(body));
  }
});
test('settings and cover addresses are checked', () => {
  assert.deepEqual(musicPeople({ HA_MUSIC_USERS: '{"A":"b"}' }), {}); assert.deepEqual(musicPeople({ HA_MUSIC_ASSISTANT: 'x', HA_MUSIC_USERS: 'kaputt' }), {}); assert.deepEqual(musicPeople({ HA_MUSIC_ASSISTANT: 'x', HA_MUSIC_USERS: '{"A":5}' }), {});
  assert.equal(coverAddress('https://image-cdn-ak.spotifycdn.com/image/x'), 'https://image-cdn-ak.spotifycdn.com/image/x');
  for (const bad of ['http://i.scdn.co/x', 'https://evilscdn.co/x', 'https://i.scdn.co.evil.example/x', 'https://u@i.scdn.co/x', 'javascript:x', null]) assert.equal(coverAddress(bad), undefined);
});
