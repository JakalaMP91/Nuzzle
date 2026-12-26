import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { readFileSync, mkdirSync } from 'node:fs';
import { browserLaunchOptions } from './browser-options.mjs';
import { syntheticApartment, syntheticRobotMap } from './synthetic-apartment.mjs';
import { createDashboardSyncService } from '../lib/dashboard-sync-service.ts';
import { sqliteTestDb } from '../lib/sqlite-test-db.mjs';

// Two devices share one mocked household. No real Home Assistant is contacted.
const { chromium } = createRequire(import.meta.url)('playwright');
const bundle = await build({ stdin: { contents: `import Home from './app/page'; import {NuzzleThemeProvider} from './components/nuzzle-theme'; import {createRoot} from 'react-dom/client'; createRoot(document.getElementById('root')).render(<NuzzleThemeProvider><Home/></NuzzleThemeProvider>);`, loader: 'tsx', resolveDir: process.cwd() }, bundle: true, jsx: 'automatic', write: false, loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' } });
const css = ['app/globals.css', 'app/diary.css', 'features/dashboard3d/dashboard.css', 'features/dashboard3d/apartment.css'].map(file => readFileSync(file, 'utf8').replace(/^@import.*$/gm, '')).join('\n');
const service = createDashboardSyncService({ db: sqliteTestDb(['0015_dashboard_model.sql']).db, identify: async () => 'test@example.test' });
const lights = { 'light.a': { state: 'off', can_dim: true }, 'light.b': { state: 'off', can_dim: true }, 'light.c': { state: 'unavailable' } };
const sensors = { 'sensor.w_state': 'running', 'sensor.w_phase': 'Spülen', 'sensor.w_remaining': '34', 'sensor.w_progress': '60', 'sensor.temp': '21.6', 'sensor.hum': '57.98' };
const box = { state: 'playing', media: { title: 'Testlied', artist: 'Testband', volume: 20, cover: 'abc', shuffle: false, can: ['play', 'pause', 'next', 'previous', 'volume', 'shuffle', 'browse', 'library', 'queue'] } }; const second = { state: 'idle', media: { volume: 10, can: ['play', 'volume', 'browse', 'library'] } }; let music = [], together = false;
const own = { title: 'Eigene Liste', type: 'music', id: 'library://playlist/1', kind: 'playlist', play: true, expand: true, owners: ['Anna'] }, other = { ...own, title: 'Fremde Liste', id: 'library://playlist/2', owners: ['Ben'] }, song = { title: 'Lied Eins', type: 'music', id: 'library://track/1', artist: 'Testband', kind: 'track', play: true, expand: false };
const coffee = { mode: 'Standby', profile: 'Klassik', status: 'Idle' }; let brew = [], brewError = null;
const coffeeStates = () => [{ entity_id: 'sensor.k_mode', state: coffee.mode }, { entity_id: 'sensor.k_selected_profile', state: coffee.profile }, { entity_id: 'sensor.k_status', state: coffee.status }, { entity_id: 'sensor.k_current', state: '93' }, { entity_id: 'sensor.k_target', state: coffee.mode === 'Standby' ? '0' : '93' }, { entity_id: 'select.k_mode', state: coffee.mode, controllable: true, options: ['Standby', 'Brew', 'Steam', 'Hot Water', 'Grind'] }, { entity_id: 'select.k_profile', state: coffee.profile, controllable: true, options: ['Klassik', 'Turbo', '[Utility] Descale'] }, { entity_id: 'button.k_start_brew', state: 'unknown', controllable: true }, { entity_id: 'button.k_stop_brew', state: 'unknown', controllable: true }];
let commands = [], failOn = null;
const robo = { state: 'docked', controllable: true, mode: { value: 'custom', options: ['vacuum', 'vac_and_mop', 'mop', 'custom'] }, fan: { value: 'balanced', options: ['balanced', 'max', 'off'] }, water: { value: 'medium', options: ['off', 'medium'] }, route: { value: null, options: [] }, map: '1', values: { battery: '90', status: 'charging_complete' }, queue: { jobs: [], hold: null, plan: null } }, home = [.4, .4]; let roboAt = home, sweeps = [], asked = 0;
const shots = process.env.APARTMENT_TEST_SCREENSHOTS; if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch(browserLaunchOptions());

async function device(viewport) {
  const context = await browser.newContext({ viewport, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' }), errors = [];
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== 'http://localhost') return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script>` });
    if (url.pathname === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text });
    if (url.pathname === '/api/home-assistant/states') return route.fulfill({ json: { states: Object.entries(lights).map(([entity_id, light]) => ({ entity_id, controllable: true, ...light })).concat(Object.entries(sensors).map(([entity_id, state]) => ({ entity_id, state })), [{ entity_id: 'media_player.box', controllable: true, ...box }, { entity_id: 'media_player.two', controllable: true, ...second }, { entity_id: 'weather.test', state: 'rainy', weather: { temperature: 7.6, humidity: 90, wind: 12 } }], coffeeStates()) } });
    if (url.pathname === '/api/home-assistant/media') {
      if (request.method() === 'GET') return route.fulfill({ status: 404, json: {} });
      const command = request.postDataJSON(); music.push(command);
      if (command.action === 'browse') return route.fulfill({ json: { items: [song] } });
      if (command.action === 'library' || command.action === 'search') return route.fulfill({ json: { items: command.query ? [song, other] : command.kind === 'playlist' ? together ? [own, other].map(item => ({ ...item, owners: ['Anna', 'Ben'] })) : [own, other] : [], me: 'Anna', people: ['Anna', 'Ben'], missing: [] } });
      if (command.action === 'take') { second.state = 'playing'; second.media.title = box.media.title; box.state = 'idle'; return route.fulfill({ json: { entity_id: command.entity_id, ...second } }); }
      if (command.action === 'shuffle') { box.media.shuffle = command.shuffle; return route.fulfill({ json: { entity_id: command.entity_id, ...box } }); }
      if (command.action === 'volume') box.media.volume = command.volume; else box.state = command.action === 'pause' ? 'paused' : 'playing';
      return route.fulfill({ json: { entity_id: command.entity_id, ...box } });
    }
    if (url.pathname === '/api/home-assistant/coffee') {
      const command = request.postDataJSON(); brew.push(command);
      if (brewError) return route.fulfill({ status: 502, json: { error: brewError } });
      if (command.action === 'mode') coffee.mode = command.mode; else if (command.action === 'profile') coffee.profile = command.profile; else coffee.status = command.action === 'stop' ? 'Idle' : command.mode === 'Brew' ? 'Brewing' : 'Pouring Water';
      return route.fulfill({ json: { done: true } });
    }
    if (url.pathname === '/api/home-assistant/vacuum') {
      const part = url.searchParams.get('part');
      if (part === 'map') return route.fulfill({ contentType: 'image/png', body: syntheticRobotMap(roboAt) });
      if (part === 'position') asked++;
      if (part === 'position') return route.fulfill({ json: { x: 20000 + Math.round(roboAt[0] * 1000), y: 30000 - Math.round(roboAt[1] * 1000) } });
      if (part === 'rooms') return route.fulfill({ json: { rooms: [{ id: 16, name: 'Raum links' }], routines: [{ id: 0, name: 'Abends' }] } });
      if (request.method() === 'GET') return route.fulfill({ json: robo });
      const command = request.postDataJSON(); sweeps.push(command);
      if (command.action === 'queue') robo.queue.jobs.push({ id: `q${sweeps.length}`, label: command.label, job: command.job }); else if (command.action === 'unqueue') robo.queue.jobs = robo.queue.jobs.filter(item => item.id !== command.id); else if (command.action === 'dock') { robo.state = 'docked'; roboAt = home; } else if (command.action === 'pause') robo.state = 'paused'; else if (command.action === 'resume' || command.action === 'rooms' || command.action === 'zone') { robo.state = 'cleaning'; roboAt = [2, 2]; robo.values.progress = '30'; }
      if (['start', 'rooms', 'zone'].includes(command.action)) robo.queue.plan = { action: command.action, rooms: command.rooms, area: command.area, mode: command.mode, repeat: command.repeat }; else if (command.action === 'dock') robo.queue.plan = null;
      robo.map += '1'; return route.fulfill({ json: { done: true } });
    }
    if (url.pathname === '/api/home-assistant/control') {
      const command = request.postDataJSON(), light = lights[command.entity_id]; commands.push(command);
      if (command.entity_id === failOn) return route.fulfill({ status: 502, json: { error: 'x' } });
      if (command.brightness !== undefined) light.brightness = command.brightness; else { light.state = command.state ?? (light.state === 'on' ? 'off' : 'on'); if (light.state === 'on') light.brightness ??= 255; }
      return route.fulfill({ json: { entity_id: command.entity_id, state: light.state, ...(light.state === 'on' ? { brightness: light.brightness } : {}) } });
    }
    if (url.pathname === '/api/dashboard-model') {
      const response = await service[request.method()](new Request(url, { method: request.method(), headers: { origin: 'http://localhost', 'content-type': request.headers()['content-type'] ?? 'text/plain' }, ...(request.method() === 'GET' ? {} : { body: request.postData() }) }));
      return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') ?? undefined, body: await response.text() });
    }
    return route.fulfill({ status: 503, json: {} });
  });
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(10000);
  await page.goto('http://localhost'); await page.locator('.app-shell').waitFor();
  const open = () => page.locator(viewport.width < 700 ? '.bottom-nav-scroll button' : '.rail-link').filter({ hasText: '3D' }).click();
  return { page, open, errors, chip: name => page.locator('.home3d-chip').filter({ hasText: name }) };
}
const ready = page => page.locator('.home3d-tools').waitFor().then(() => page.locator('.home3d-cover').waitFor({ state: 'detached' }));

try {
  const phone = await device({ width: 390, height: 844 }), { page } = phone; await phone.open();
  await page.getByRole('button', { name: 'Zu den Einstellungen' }).click();
  await page.locator('input[type=file][aria-label="3D-Modell auswählen"]:enabled').setInputFiles({ name: 'home.glb', mimeType: 'model/gltf-binary', buffer: syntheticApartment() });
  await page.getByText('Auf allen Geräten verfügbar').waitFor(); await phone.open(); await ready(page);
  await page.getByRole('button', { name: 'Lampen verbinden', exact: true }).click();
  for (const [spot, entity, name] of [['Testlampe A', 'light.a', 'Leselampe'], ['Testlampe B', 'light.b', ''], ['Testlampe C', 'light.c', '']]) {
    await page.locator('.home3d-row').filter({ hasText: spot }).getByRole('button', { name: 'Verbinden', exact: true }).click();
    const dialog = page.getByRole('dialog'); await dialog.getByLabel('Lampe in Home Assistant').selectOption(entity); if (name) await dialog.getByLabel('Eigener Name').fill(name);
    await dialog.getByRole('button', { name: 'Speichern' }).click(); await dialog.waitFor({ state: 'detached' });
  }
  await page.getByRole('button', { name: 'Fertig' }).click(); assert.equal(commands.length, 0, 'connecting never switches');
  console.log('PASS model is shared and lamps are connected once');

  const tablet = await device({ width: 1180, height: 820 }); await tablet.open(); await ready(tablet.page);
  await tablet.chip('Raum rechts').getByText('Nicht verfügbar').waitFor();
  assert.equal(await tablet.chip('Raum rechts').locator('.home3d-power').isDisabled(), true, 'unavailable is neither off nor switchable');
  console.log('PASS second device receives model and connections');

  await tablet.page.getByRole('button', { name: 'Raum links einschalten' }).click();
  await tablet.chip('Raum links').getByText('2 von 2 an').waitFor(); assert.deepEqual(commands.map(item => item.entity_id), ['light.a', 'light.b']);
  console.log('PASS whole room is switched lamp by lamp');

  commands = []; await tablet.chip('Raum links').locator('button').first().click(); await tablet.page.getByRole('heading', { name: 'Raum links' }).waitFor();
  const slider = tablet.page.getByLabel('Leselampe Helligkeit'); await slider.focus(); await slider.press('Home');
  await tablet.page.waitForFunction(() => document.querySelector('.home3d-row small')?.textContent === '1 %'); assert.equal(commands.length, 1); assert.equal(commands[0].brightness, 3);
  await tablet.page.waitForTimeout(300); if (shots) await tablet.page.screenshot({ path: `${shots}/tablet-room.png` });
  // The marker sits on the canvas: a real tap at its position must switch exactly this lamp.
  const marker = await tablet.page.locator('.home3d-lamp:not([hidden]) i').nth(1).boundingBox(); commands = [];
  await tablet.page.mouse.click(marker.x + marker.width / 2, marker.y + marker.height / 2);
  await tablet.page.locator('.home3d-row').filter({ hasText: 'Testlampe B' }).getByText('Aus', { exact: true }).waitFor(); assert.deepEqual(commands.map(item => item.entity_id), ['light.b']);
  console.log('PASS single lamp by marker and brightness by slider');

  await tablet.page.getByRole('button', { name: 'Zur Übersicht' }).click(); await tablet.page.waitForTimeout(300); commands = [];
  const view = await tablet.page.locator('.home3d-view').boundingBox(), x = view.x + view.width / 2, y = view.y + view.height / 2;
  await tablet.page.mouse.move(x, y); await tablet.page.mouse.down(); await tablet.page.mouse.move(x + 160, y + 30, { steps: 6 }); await tablet.page.mouse.up();
  await tablet.page.getByRole('button', { name: 'Ansicht zurücksetzen' }).click(); await tablet.page.getByRole('button', { name: 'Ansicht zurücksetzen' }).waitFor({ state: 'detached' });
  assert.equal(commands.length, 0, 'dragging never switches'); assert.equal(await tablet.page.locator('.home3d-panel').count(), 0, 'dragging never opens a room');
  for (const { page: view } of [phone, tablet]) {
    await view.mouse.move(200, 30); await view.mouse.wheel(0, 900); await view.waitForTimeout(150);
    assert.deepEqual(await view.evaluate(() => { scrollTo(0, 500); const top = document.querySelector('.topbar').getBoundingClientRect().top, stage = document.querySelector('.dashboard3d-stage').getBoundingClientRect(), nav = document.querySelector('.bottom-nav').getBoundingClientRect(); return [scrollY, document.documentElement.scrollHeight - innerHeight, top, Math.round(stage.bottom - (nav.height ? nav.top : innerHeight))]; }), [0, 0, 0, 0], 'the page fills the screen exactly and never scrolls');
  }
  await tablet.page.locator('.rail-link').first().click(); assert.equal(await tablet.page.evaluate(() => getComputedStyle(document.querySelector('.main-surface')).overflowY), 'visible', 'other areas still scroll'); await tablet.open(); await ready(tablet.page);
  console.log('PASS free movement, reset and no page scrolling');

  lights['light.a'] = { state: 'off', can_dim: true }; lights['light.b'] = { state: 'off', can_dim: true };
  commands = []; await page.reload(); await page.locator('.app-shell').waitFor(); await phone.open(); await ready(page);
  await page.locator('.home3d-activity button').filter({ hasText: 'Testwäsche' }).getByText('34 min').waitFor(); if (shots) await page.screenshot({ path: `${shots}/phone-activity.png` });
  await page.locator('.home3d-activity > button').click(); await page.getByRole('heading', { name: 'Raum links' }).waitFor();
  await page.locator('.home3d-machine').getByText(/Läuft · Spülen · fertig gegen/).waitFor(); assert.match(await page.locator('.home3d-climate').innerText(), /21,6 °C[^]*58 %/);
  assert.equal(await page.locator('.home3d-machine button').count(), 0, 'machines are never switchable'); assert.equal(commands.length, 0);
  console.log('PASS running machine and climate are shown read-only');

  await page.getByRole('button', { name: 'Zur Übersicht' }).click(); await page.getByRole('button', { name: 'Lampen verbinden', exact: true }).click();
  await page.locator('.home3d-row').filter({ hasText: 'Leselampe' }).getByRole('button', { name: 'Ändern', exact: true }).click();
  const dialog = page.getByRole('dialog'); await dialog.getByLabel('Gemeinsam schalten mit').selectOption('light.b'); await dialog.getByRole('button', { name: 'Speichern' }).click(); await dialog.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Fertig' }).click(); await phone.chip('Raum links').locator('button').first().click();
  const pair = page.locator('.home3d-link'); assert.equal(await pair.locator('.home3d-row').count(), 1); commands = [];
  await pair.getByRole('button', { name: /einschalten/ }).click(); await page.waitForFunction(() => document.querySelector('.home3d-link small')?.textContent?.includes('%')); assert.deepEqual(commands.map(item => item.entity_id), ['light.a', 'light.b']);
  await pair.getByRole('button', { name: /einzeln schalten/ }).click(); assert.equal(await pair.locator('.home3d-row').count(), 3); commands = [];
  await pair.locator('.home3d-row').nth(2).getByRole('button', { name: /ausschalten/ }).click(); await pair.getByText('1 von 2 an').waitFor(); assert.deepEqual(commands.map(item => item.entity_id), ['light.b']);
  if (shots) await page.screenshot({ path: `${shots}/phone-linked.png` });
  // The bar on top of the panel: drag up for more tiles, drag down for more home, tap for the standard size.
  const sheet = page.locator('.home3d-panel'), tall = async () => (await sheet.boundingBox()).height, bar = page.locator('.home3d-grip'), pull = async distance => { const box = await bar.boundingBox(), x = box.x + 40, y = box.y + 8; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + distance, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(150); };
  const standard = await tall(); commands = []; await pull(120); const low = await tall(); assert.ok(Math.abs(standard - 120 - low) < 4, `smaller ${standard} ${low}`); await pull(-60); assert.ok(Math.abs(await tall() - low - 60) < 4); if (shots) await page.screenshot({ path: `${shots}/phone-low.png` });
  await page.reload(); await page.locator('.app-shell').waitFor(); await phone.open(); await ready(page); await phone.chip('Raum links').locator('button').first().click(); await page.waitForTimeout(500); assert.ok(Math.abs(await tall() - low - 60) < 4, 'size is remembered');
  await pair.getByRole('button', { name: /einzeln schalten/ }).click();
  await bar.click({ position: { x: 40, y: 8 } }); await page.waitForTimeout(150); assert.ok(await tall() >= standard - 4); if (shots) await page.screenshot({ path: `${shots}/phone-tall.png` }); await bar.focus(); await bar.press('Enter'); await page.waitForTimeout(100); assert.ok(Math.abs(await tall() - standard) < 90); assert.equal(commands.length, 0, 'pulling never switches');
  console.log('PASS panel is pulled to another size and remembers it');
  console.log('PASS linked lamps switch together and one by one');

  await page.getByRole('button', { name: 'Zur Übersicht' }).click(); await page.locator('.home3d-playing').getByText('Testlied').waitFor(); music = [];
  await page.getByRole('button', { name: 'Testbox pausieren' }).click(); await page.getByRole('button', { name: 'Testbox abspielen' }).waitFor(); assert.deepEqual(music, [{ entity_id: 'media_player.box', action: 'pause' }]);
  await page.getByRole('button', { name: 'Testbox: nächster Titel' }).click(); await page.waitForFunction(() => !document.querySelector('.home3d-playing .home3d-play').disabled); assert.equal(music.at(-1).action, 'next'); if (shots) await page.screenshot({ path: `${shots}/phone-overview-music.png` });
  await page.getByRole('button', { name: 'Testbox pausieren' }).click(); await page.getByRole('button', { name: 'Testbox abspielen' }).waitFor();
  await phone.chip('Raum rechts').locator('button').first().click(); await page.getByRole('button', { name: 'Testbox abspielen' }).click(); await page.getByRole('button', { name: 'Testbox pausieren' }).waitFor();
  const loud = page.getByLabel('Testbox Lautstärke'); music = []; await loud.focus(); await loud.press('ArrowRight'); await page.waitForFunction(() => document.querySelector('.home3d-controls label small')?.textContent === '21'); assert.deepEqual(music, [{ entity_id: 'media_player.box', action: 'volume', volume: 21 }]);
  await page.getByRole('button', { name: 'Musik wählen für Testbox' }).click(); const picker = page.getByRole('dialog'); await picker.getByText('Fremde Liste').waitFor();
  assert.deepEqual(await picker.locator('h3').allInnerTexts(), ['Deine Playlists', 'Playlists von Ben']); if (shots) await page.screenshot({ path: `${shots}/phone-music.png` });
  assert.equal(await picker.locator('.home3d-owner').count(), 2); together = true; await picker.getByRole('button', { name: 'Alben' }).click(); await picker.getByRole('button', { name: 'Playlists' }).click(); await picker.getByText('noch keiner Person').waitFor(); assert.equal(await picker.locator('.home3d-owner').count(), 0, 'entries of everyone are not marked twice'); together = false;
  await picker.getByLabel('Musik suchen').fill('lied'); await picker.getByText('Lied Eins').waitFor(); assert.deepEqual(music.at(-1), { entity_id: 'media_player.box', action: 'search', query: 'lied' }); assert.deepEqual(await picker.locator('h3').allInnerTexts(), ['Playlists', 'Titel']);
  await picker.locator('li button').filter({ hasText: 'Fremde Liste' }).click(); await picker.getByText('Lied Eins').waitFor(); await picker.getByRole('button', { name: 'Zufällig' }).click(); await picker.waitFor({ state: 'detached' });
  assert.deepEqual(music.at(-1), { entity_id: 'media_player.box', action: 'start', type: 'music', id: 'library://playlist/2', shuffle: true, owner: 'Ben' });
  await page.getByRole('button', { name: 'Testbox Zufallswiedergabe' }).click(); await page.waitForFunction(() => document.querySelector('.home3d-shuffle').getAttribute('aria-pressed') === 'true'); assert.deepEqual(music.at(-1), { entity_id: 'media_player.box', action: 'shuffle', shuffle: true });
  await page.getByRole('button', { name: 'Zur Übersicht' }).click(); commands = []; const burning = Object.entries(lights).filter(([, light]) => light.state === 'on').map(([id]) => id); assert.ok(burning.length);
  await page.getByRole('button', { name: 'Gute Nacht: alle Lampen ausschalten' }).click(); await page.getByText('Alles aus', { exact: true }).waitFor(); assert.deepEqual(commands.map(item => item.entity_id).sort(), burning.sort()); assert.ok(Object.values(lights).every(light => light.state !== 'on')); assert.equal(await page.getByRole('button', { name: /^Gute Nacht/ }).count(), 0);
  console.log('PASS good night switches off exactly the lamps that are on');
  await phone.chip('Raum rechts').locator('button').first().click();
  const taking = page.getByRole('button', { name: 'Musik von Testbox hierher holen' });
  box.media.can = box.media.can.map(item => item === 'queue' ? 'title' : item); await taking.getByText('Testlied, danach ähnliche Musik').waitFor(); if (shots) await page.screenshot({ path: `${shots}/phone-take-outside.png` }); box.media.can = box.media.can.map(item => item === 'title' ? 'queue' : item); await taking.getByText('Testlied', { exact: true }).waitFor();
  await taking.waitFor(); if (shots) await page.screenshot({ path: `${shots}/phone-take.png` }); await taking.click(); await taking.waitFor({ state: 'detached' });
  assert.deepEqual(music.at(-1), { entity_id: 'media_player.two', action: 'take', from: 'media_player.box' }); second.state = 'idle'; delete second.media.title; box.state = 'playing';
  lights['light.a'].state = lights['light.a'].state === 'on' ? 'off' : 'on'; const seen = Date.now(); await page.waitForRequest(request => request.url().endsWith('/states'), { timeout: 5000 }); assert.ok(Date.now() - seen < 4500, 'changes from elsewhere show up within seconds'); lights['light.a'].state = lights['light.a'].state === 'on' ? 'off' : 'on';
  console.log('PASS speaker is paused, resumed, adjusted and started from the selection');

  const card = page.locator('.home3d-coffee:not(.home3d-robot)'), stop = card.getByRole('button', { name: 'Stopp' }); await card.getByRole('button', { name: 'Testmaschine einschalten' }).click(); await card.getByText('Bereit', { exact: false }).waitFor();
  assert.deepEqual(await card.locator('option').allInnerTexts(), ['Klassik', 'Turbo'], 'maintenance profiles are not offered');
  await card.getByLabel('Profil').selectOption('Turbo'); await page.waitForFunction(() => document.querySelector('.home3d-coffee select')?.value === 'Turbo' && !document.querySelector('.home3d-coffee select').disabled); brew = [];
  await card.getByRole('button', { name: 'Espresso starten' }).click(); if (shots) await page.screenshot({ path: `${shots}/phone-coffee.png` }); await card.getByRole('button', { name: 'Abbrechen' }).click(); assert.equal(brew.length, 0, 'nothing runs without confirmation');
  await card.getByRole('button', { name: 'Espresso starten' }).click(); await card.getByRole('button', { name: 'Ja, starten' }).click(); await card.getByText('Espresso läuft').waitFor(); assert.deepEqual(brew, [{ machine: 'k', action: 'start', mode: 'Brew', profile: 'Turbo' }]);
  assert.equal(await card.getByRole('button', { name: 'Heißwasser' }).isDisabled(), true); await stop.click(); await stop.waitFor({ state: 'detached' }); assert.deepEqual(brew.at(-1), { machine: 'k', action: 'stop' });
  await card.getByRole('button', { name: 'Milchschaum' }).click(); await card.getByText('Bereit für Milchschaum', { exact: false }).waitFor(); assert.equal(await card.getByRole('button', { name: /starten/ }).count(), 0, 'steam is only heated');
  await card.getByRole('button', { name: 'Heißwasser' }).click(); await card.getByRole('button', { name: 'Heißwasser starten' }).click(); brewError = 'Nicht bestätigt'; await card.getByRole('button', { name: 'Ja, starten' }).click(); await card.getByRole('alert').waitFor(); assert.equal(await stop.count(), 1, 'stop stays after an unclear start');
  brewError = null; await stop.click(); await stop.waitFor({ state: 'detached' }); await card.getByRole('button', { name: 'Testmaschine in Standby schalten' }).click(); await card.getByText('Standby', { exact: true }).waitFor(); assert.equal(brew.filter(item => item.action === 'start').length, 2, 'no start is repeated');
  console.log('PASS coffee machine: power, profile, confirmed start, stop, steam and hot water');

  await page.getByRole('button', { name: 'Zur Übersicht' }).click(); await phone.chip('Raum rechts').locator('button').first().click();
  await page.getByText('In der Roborock-App heißt kein Raum', { exact: false }).waitFor(); assert.equal(await page.getByRole('button', { name: 'Raum reinigen' }).isDisabled(), true, 'a room unknown to the robot cannot be started');
  await page.getByRole('button', { name: 'Zur Übersicht' }).click(); await phone.chip('Raum links').locator('button').first().click();
  const tidy = page.locator('.home3d-robot').filter({ hasText: 'Raum links reinigen mit Testroboter' }); await tidy.getByRole('button', { name: /Optionen/ }).click(); assert.equal(await tidy.getByRole('button', { name: 'Je Raum' }).getAttribute('aria-pressed'), 'true', 'settings from the Roborock app stay the default'); await tidy.getByRole('button', { name: 'Saugen' }).click();
  const anchor = await page.evaluate(() => JSON.parse(localStorage.getItem('nuzzle-robot-anchor'))); assert.ok(Math.abs(anchor.x + 20) < .15 && Math.abs(anchor.z - 30) < .15, `station ties robot and model together: ${JSON.stringify(anchor)}`); await tidy.getByRole('button', { name: 'Raum reinigen' }).click();
  await tidy.getByText('Reinigt diesen Raum').waitFor(); await tidy.getByRole('button', { name: 'Danach Raum links reinigen' }).click(); await page.getByRole('button', { name: 'Zur Übersicht' }).click();
  const chip = page.locator('.home3d-chip.is-robot'); await chip.getByText('Reinigt Raum links', { exact: false }).waitFor(); await chip.getByText('1 wartet', { exact: false }).waitFor(); assert.equal(await page.locator('.home3d-room-tag .is-planned').count(), 1, 'the planned room is marked in the overview');
  await chip.locator('button').first().click(); const robot = page.getByRole('region', { name: 'Testroboter' }); await robot.getByText('Jetzt', { exact: true }).waitFor(); assert.deepEqual(await robot.locator('.home3d-queue li span').allInnerTexts(), ['Raum links: saugen', 'Raum links: saugen']); if (shots) await page.screenshot({ path: `${shots}/phone-queue.png` });
  assert.deepEqual(sweeps.pop(), { action: 'queue', label: 'Raum links: saugen', job: { action: 'rooms', rooms: [16], mode: 'vacuum', repeat: 1 } }); await robot.getByRole('button', { name: /aus der Warteschlange/ }).click(); await robot.locator('.home3d-queue li').nth(1).waitFor({ state: 'detached' }); sweeps.pop();
  await robot.getByRole('button', { name: 'Pause' }).click(); await robot.getByRole('button', { name: 'Fortsetzen' }).waitFor(); await robot.getByRole('button', { name: 'Beenden' }).click();
  await robot.getByRole('button', { name: 'Ganze Wohnung' }).waitFor(); await robot.locator('.home3d-queue').waitFor({ state: 'detached' }); assert.deepEqual(sweeps, [{ action: 'rooms', rooms: [16], mode: 'vacuum', repeat: 1 }, { action: 'pause' }, { action: 'dock' }]);
  await robot.getByRole('button', { name: 'Raum links', exact: true }).click(); await robot.getByRole('button', { name: '1 Raum' }).waitFor(); if (shots) await page.screenshot({ path: `${shots}/phone-steer.png` });
  await robot.getByRole('button', { name: 'Bereich' }).click(); await page.waitForTimeout(900); const go = page.getByRole('button', { name: 'Bereich reinigen' }); assert.equal(await go.isDisabled(), true, 'nothing starts without an area');
  const floor = await page.locator('.home3d-view').boundingBox(), mid = [floor.x + floor.width / 2, floor.y + floor.height * .35]; await page.mouse.move(mid[0] - 50, mid[1] - 40); await page.mouse.down(); await page.mouse.move(mid[0] + 50, mid[1] + 40, { steps: 4 }); await page.mouse.up();
  if (shots) await page.screenshot({ path: `${shots}/phone-zone.png` }); const size = (await page.locator('.home3d-zone p').first().innerText()).match(/([\d,]+) × ([\d,]+) m/).slice(1).map(value => Number(value.replace(',', '.')));
  await go.click(); await page.locator('.home3d-zone').waitFor({ state: 'detached' }); const { zone, area, ...rest } = sweeps.at(-1); assert.ok(Math.abs(area[2] - area[0] - size[0]) < .051 && area[0] >= 0 && area[2] <= 6, `the drawn area is shared with the other devices: ${area}`); assert.deepEqual(rest, { action: 'zone', mode: 'vacuum', repeat: 1 });
  assert.ok(Math.abs((zone.x2 - zone.x1) / 1000 - size[0]) < .15 && Math.abs((zone.y2 - zone.y1) / 1000 - size[1]) < .15, 'the area reaches the robot in its own size'); assert.ok(zone.x1 > 19900 && zone.x2 < 26100 && zone.y1 > 25900 && zone.y2 < 30100, 'the area lies inside the home');
  await chip.getByText('Reinigt Bereich', { exact: false }).waitFor(); asked = 0; roboAt = [2.4, 3.2]; await page.waitForTimeout(5500); assert.ok(asked >= 1 && asked <= 3, `position is followed between two maps, but gently: ${asked}`); if (shots) await page.screenshot({ path: `${shots}/phone-robot.png` }); robo.state = 'docked'; roboAt = home;
  console.log('PASS robot: room, queue, pause, return, unknown room and drawn area');

  { // Devices in the model lead to their controls, opened parts scroll into sight, zooming out of a room leaves it.
    const { page: view } = tablet, stage = await view.locator('.home3d-view').boundingBox(), inside = async locator => { await view.waitForTimeout(300); const box = await locator.boundingBox(), panel = await view.locator('.home3d-panel').boundingBox(); return box.y >= panel.y - 1 && box.y + Math.min(box.height, 40) <= panel.y + panel.height + 1; };
    const press = async name => { await view.waitForTimeout(500); const at = await view.locator(`[data-device="${name}"]`).evaluate(node => { const { x, y } = new DOMMatrix(getComputedStyle(node).transform).transformPoint(new DOMPoint(0, 0)); return [x, y]; }); await view.mouse.click(stage.x + at[0], stage.y + at[1]); };
    await view.getByRole('img', { name: 'Draußen Regen, 8 °C, 90 % Luftfeuchtigkeit, Wind 12 km/h' }).waitFor(); if (shots) await view.screenshot({ path: `${shots}/tablet-weather.png` });
    // The music card would cover the robot in this small test home.
    box.state = 'idle'; await view.locator('.home3d-playing').waitFor({ state: 'detached' }); await press('robo'); const panel = view.getByRole('region', { name: 'Testroboter' }); await panel.waitFor(); assert.equal(await view.locator('.home3d-weather').count(), 0, 'weather belongs to the whole home');
    await panel.getByRole('button', { name: 'Optionen für Testroboter' }).click(); assert.ok(await inside(panel.locator('.home3d-options')), 'opened options are visible'); await view.getByRole('button', { name: 'Zur Übersicht' }).click();
    await press('kaffee'); await view.getByRole('heading', { name: 'Raum rechts' }).waitFor(); assert.ok(await inside(view.locator('.home3d-coffee:not(.home3d-robot)')), 'the tapped device is visible');
    await view.mouse.move(stage.x + 250, stage.y + stage.height / 2); await view.mouse.wheel(0, 100); await view.waitForTimeout(700); assert.equal(await view.locator('.home3d-panel').count(), 1, 'a small zoom stays in the room');
    for (let step = 0; step < 12; step++) await view.mouse.wheel(0, 200); await view.locator('.home3d-panel').waitFor({ state: 'detached' }); await view.locator('.home3d-weather').waitFor();
    console.log('PASS devices open their controls, zooming out leaves the room, weather in the overview');
  }

  lights['light.a'] = { state: 'off', can_dim: true }; lights['light.b'] = { state: 'off', can_dim: true }; failOn = 'light.a'; commands = [];
  await page.reload(); await page.locator('.app-shell').waitFor(); await phone.open(); await ready(page);
  await page.getByRole('button', { name: 'Raum links einschalten' }).click(); await page.waitForFunction(() => document.querySelector('.home3d .dashboard3d-notice'));
  await page.waitForTimeout(500); assert.deepEqual(commands.map(item => item.entity_id), ['light.a'], 'first unconfirmed command stops the room'); assert.equal(lights['light.b'].state, 'off');
  if (shots) await page.screenshot({ path: `${shots}/phone-error.png` });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  console.log('PASS unconfirmed command stops the rest of the room');
  assert.deepEqual([...phone.errors, ...tablet.errors], []);
} finally { await browser.close(); }
