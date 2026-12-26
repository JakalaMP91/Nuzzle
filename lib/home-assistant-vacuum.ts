import { controlPermissions, guardControl, readControlBody, trustedHaOrigin, type LightConfig } from './home-assistant-control.ts';
import { changeQueue, planOf, queueLimit, readQueue, settlePlan, type QueueDb, type RobotJob, type RobotPlan } from './robot-queue.ts';

/** HA_VACUUM lists role=entity pairs, e.g. "vacuum=vacuum.x,battery=sensor.x_battery,routine=button.x_abends". */
export type VacuumConfig = LightConfig & { HA_VACUUM?: string; DB?: QueueDb };
type Identity = (request: Request) => Promise<string | null>;
type Raw = { state: string; attributes: Record<string, unknown> };
export type VacuumChoice = { value: string | null; options: string[] };
export type VacuumState = { state: string; controllable: boolean; mode: VacuumChoice; fan: VacuumChoice; water: VacuumChoice; route: VacuumChoice; map: string | null; values: Record<string, string>; queue: { jobs: { id: string; label: string; job: RobotJob }[]; hold: string | null; plan: RobotPlan | null } | null };
export type VacuumReadings = { state: string; status: string | null; running: boolean | null };
export type VacuumPlace = { rooms: { id: number; name: string }[]; routines: { id: number; name: string }[] };

const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
const sensors = ['battery', 'status', 'error', 'dock_error', 'progress', 'area', 'minutes', 'drying', 'running'];
const kinds: Record<string, RegExp> = { vacuum: /^vacuum\./, mode: /^select\./, water: /^select\./, route: /^select\./, floor: /^select\./, map: /^image\./, routine: /^button\./, ...Object.fromEntries(sensors.map(role => [role, /^(sensor|binary_sensor)\./])) };
const missing = new Set(['unknown', 'unavailable', '']);
const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 60).slice(0, 30) : [];
const starts = ['start', 'rooms', 'zone', 'routine'];
const simple: Record<string, string> = { pause: 'pause', resume: 'start', dock: 'return_to_base', stop: 'stop', locate: 'locate' };
// "custom" keeps the settings made for each room in the Roborock app.
const modes = ['both', 'vacuum', 'mop', 'custom'], modeOptions: Record<string, string> = { both: 'vac_and_mop', vacuum: 'vacuum', mop: 'mop', custom: 'custom' };
// Several open devices share one reading, because every one asks the Roborock cloud.
const lastPosition = new WeakMap<object, { at: number; x: number; y: number }>();

export function vacuumEntities(config: VacuumConfig): { roles: Record<string, string>; routines: string[] } | null {
  const roles: Record<string, string> = {}, routines: string[] = [];
  for (const pair of (config.HA_VACUUM ?? '').split(',').map(value => value.trim()).filter(Boolean)) {
    const [role, entity, ...rest] = pair.split('=');
    if (rest.length || !entity || !Object.hasOwn(kinds, role) || !kinds[role].test(entity) || !/^[a-z_]+\.[a-z0-9_]+$/.test(entity) || roles[role]) return null;
    if (role === 'routine') routines.push(entity); else roles[role] = entity;
  }
  return roles.vacuum && routines.length <= 20 ? { roles, routines } : null;
}

// Only listed people may move the robot; the list is the same as for lamps.
const mayControl = (config: VacuumConfig, user: string, entity: string) => controlPermissions({ ...config, HA_ALLOWED_ENTITIES: entity }, user, entity, kinds.vacuum).length === 1;
const caller = (config: VacuumConfig, origin: URL) => (path: string, body?: unknown) => config.HA_VPC!.fetch(new URL(path, origin).toString(), { method: body ? 'POST' : 'GET', redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${config.HA_TOKEN}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
type Call = ReturnType<typeof caller>;
async function read(call: Call, entity: string): Promise<Raw> {
  const response = await call(`/api/states/${entity}`);
  if (!response.ok) throw new Error();
  const body = await response.json() as { entity_id?: unknown; state?: unknown; attributes?: unknown };
  if (body?.entity_id !== entity || typeof body.state !== 'string') throw new Error();
  return { state: body.state.slice(0, 255), attributes: body.attributes && typeof body.attributes === 'object' ? body.attributes as Record<string, unknown> : {} };
}
async function ask(call: Call, service: string, entity: string): Promise<Record<string, unknown>> {
  const response = await call(`/api/services/roborock/${service}?return_response`, { entity_id: entity });
  if (!response.ok) throw new Error();
  const answer = (await response.json() as { service_response?: Record<string, Record<string, unknown>> })?.service_response?.[entity];
  if (!answer || typeof answer !== 'object') throw new Error();
  return answer;
}
const choice = (raw: Raw | null | undefined, options = strings(raw?.attributes.options)): VacuumChoice => ({ value: raw && !missing.has(raw.state) ? raw.state : null, options });
const fanOf = (raw: Raw): VacuumChoice => ({ value: typeof raw.attributes.fan_speed === 'string' ? raw.attributes.fan_speed : null, options: strings(raw.attributes.fan_speed_list) });

export async function handleVacuumRead(request: Request, config: VacuumConfig, identity: Identity): Promise<Response> {
  const user = await identity(request);
  if (!user) return fail(401, 'Nicht angemeldet oder kein Zugriff.');
  const origin = trustedHaOrigin(config), known = vacuumEntities(config);
  if (!origin || !known || config.HA_ENABLED !== 'true' || !config.HA_TOKEN?.trim() || typeof config.HA_VPC?.fetch !== 'function') return fail(503, 'Der Saugroboter ist nicht eingerichtet.');
  const { roles, routines } = known, call = caller(config, origin), part = new URL(request.url).searchParams.get('part');
  try {
    if (part === 'map') {
      if (!roles.map) return fail(404, 'Keine Karte.');
      const response = await call(`/api/image_proxy/${roles.map}`);
      if (!response.ok) throw new Error();
      // Home Assistant labels this PNG as JPEG, so the content decides and not the header.
      const bytes = await response.arrayBuffer(), start = new Uint8Array(bytes.slice(0, 8));
      if (bytes.byteLength > 5_000_000 || ![137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => start[i] === byte)) throw new Error();
      return new Response(bytes, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    }
    if (part === 'position') {
      // Home Assistant asks the Roborock cloud for this, so it is only read before a zone is sent and while the robot is being watched.
      if (!mayControl(config, user, roles.vacuum)) return fail(403, 'Dein Konto darf den Saugroboter nicht steuern.');
      const known = lastPosition.get(config.HA_VPC); if (known && Date.now() - known.at < 2500) return Response.json({ x: known.x, y: known.y }, { headers });
      const { x, y } = await ask(call, 'get_vacuum_current_position', roles.vacuum);
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) throw new Error();
      lastPosition.set(config.HA_VPC, { at: Date.now(), x, y });
      return Response.json({ x, y }, { headers });
    }
    if (part === 'rooms') {
      const [{ maps }, floor, ...buttons] = await Promise.all([ask(call, 'get_maps', roles.vacuum), roles.floor ? read(call, roles.floor).catch(() => null) : null, ...routines.map(entity => read(call, entity).catch(() => null))]);
      const list = (Array.isArray(maps) ? maps : []) as { name?: unknown; rooms?: unknown }[];
      const map = list.find(item => floor && item.name === floor.state) ?? list.find(item => item.rooms && Object.keys(item.rooms).length) ?? list[0];
      const rooms = Object.entries(map?.rooms ?? {}).flatMap(([id, name]) => Number.isInteger(Number(id)) && typeof name === 'string' ? [{ id: Number(id), name: name.slice(0, 60) }] : []).slice(0, 40);
      const robot = await read(call, roles.vacuum), own = String(robot.attributes.friendly_name ?? '');
      return Response.json({ rooms, routines: buttons.flatMap((button, id) => { const name = String(button?.attributes.friendly_name ?? '').trim(); return button && button.state !== 'unavailable' && name ? [{ id, name: (own && name.startsWith(`${own} `) ? name.slice(own.length + 1) : name).slice(0, 60) }] : []; }) } satisfies VacuumPlace, { headers });
    }
    if (part !== null) return fail(400, 'Ungültige Anfrage.');
    const listed = Object.entries(roles).filter(([role]) => role !== 'vacuum' && role !== 'floor');
    const [robot, ...others] = await Promise.all([read(call, roles.vacuum), ...listed.map(([, entity]) => read(call, entity).catch(() => null))]);
    const queue = roles.running ? await readQueue(config.DB).catch(() => null) : null;
    const get = (role: string) => others[listed.findIndex(([name]) => name === role)];
    const values: Record<string, string> = {};
    for (const role of sensors) { const raw = get(role); if (raw && !missing.has(raw.state)) values[role] = raw.state; }
    const plan = queue && settlePlan(queue.queue, { state: robot.state, running: values.running === 'on' ? true : values.running === 'off' ? false : null }, Date.now()).plan;
    return Response.json({ state: robot.state, controllable: mayControl(config, user, roles.vacuum), mode: choice(get('mode')), fan: fanOf(robot), water: choice(get('water')), route: choice(get('route')), map: choice(get('map')).value, values, queue: queue && { jobs: queue.queue.jobs.map(({ id, label, job }) => ({ id, label, job })), hold: queue.queue.hold, plan: plan ? { action: plan.action, rooms: plan.rooms, area: plan.area, routine: plan.routine, mode: plan.mode, repeat: plan.repeat } : null } } satisfies VacuumState, { headers });
  } catch { return fail(502, 'Der Saugroboter ist nicht erreichbar.'); }
}

type Known = NonNullable<ReturnType<typeof vacuumEntities>>;
type Problem = { status: number; error: string; untouched: boolean };

function validCommand(data: Record<string, unknown>, { roles, routines }: Known): boolean {
  if (typeof data.action !== 'string') return false;
  const { action, mode, rooms, zone, area, repeat, routine, value } = data as Record<string, unknown> & { action: string }, cleaning = ['start', 'rooms', 'zone'].includes(action);
  const setting = ['fan', 'water', 'route'].includes(action), whole = (n: unknown, low: number, high: number): n is number => Number.isInteger(n) && (n as number) >= low && (n as number) <= high;
  const corners = zone && typeof zone === 'object' ? zone as Record<string, unknown> : null;
  return !(Object.keys(data).some(key => !['action', 'mode', 'rooms', 'zone', 'area', 'repeat', 'routine', 'value'].includes(key)) || !(starts.includes(action) || setting || Object.hasOwn(simple, action)) ||
    ('mode' in data && (!cleaning || !modes.includes(mode as string))) || ('repeat' in data && ((action !== 'rooms' && action !== 'zone') || !whole(repeat, 1, 2))) ||
    ('rooms' in data) !== (action === 'rooms') || ('rooms' in data && (!Array.isArray(rooms) || !rooms.length || rooms.length > 40 || !rooms.every(id => whole(id, 0, 255)) || new Set(rooms).size !== rooms.length)) ||
    ('zone' in data) !== (action === 'zone') || ('zone' in data && (!corners || Object.keys(corners).length !== 4 || !['x1', 'y1', 'x2', 'y2'].every(key => whole(corners[key], 0, 65535)) ||
      !whole((corners.x2 as number) - (corners.x1 as number), 300, 20000) || !whole((corners.y2 as number) - (corners.y1 as number), 300, 20000))) ||
    ('area' in data && (action !== 'zone' || !Array.isArray(area) || area.length !== 4 || !area.every(n => typeof n === 'number' && Math.abs(n) <= 200) || area[0] >= area[2] || area[1] >= area[3])) ||
    ('routine' in data) !== (action === 'routine') || ('routine' in data && !whole(routine, 0, routines.length - 1)) ||
    ('value' in data) !== setting || (setting && (typeof value !== 'string' || !value || value.length > 60 || (action !== 'fan' && !roles[action]))));
}

async function perform(call: Call, { roles, routines }: Known, data: Record<string, unknown>): Promise<Problem | null> {
  const { action, mode, rooms, zone, repeat, routine, value } = data as Record<string, unknown> & { action: string }, entity = roles.vacuum;
  const setting = ['fan', 'water', 'route'].includes(action), corners = zone as Record<string, unknown> | undefined;
  const nothing = (status: number, error: string): Problem => ({ status, error, untouched: true });
  const service = async (name: string, body: object) => { const response = await call(`/api/services/${name}`, body); if (!response.ok) throw new Error(); };
  const setFan = (speed: string) => service('vacuum/set_fan_speed', { entity_id: entity, fan_speed: speed });
  const setWater = (option: string) => service('select/select_option', { entity_id: roles.water, option });
  let robot: Raw, water: VacuumChoice = { value: null, options: [] }, cleaning: VacuumChoice | null = null;
  // Pause, stop and the way home skip these checks: they must work whatever the readings say.
  if (starts.includes(action) || setting) {
    try {
      robot = await read(call, entity);
      if (missing.has(robot.state)) throw new Error();
      if ('mode' in data && roles.mode) cleaning = choice(await read(call, roles.mode));
      else if ('mode' in data && roles.water) water = choice(await read(call, roles.water));
      if (starts.includes(action) && robot.state === 'cleaning') return nothing(409, 'Der Saugroboter arbeitet gerade. Bitte zuerst beenden.');
      if (starts.includes(action) && robot.state === 'error') return nothing(409, 'Der Saugroboter meldet eine Störung. Bitte zuerst dort nachsehen.');
      if (action === 'fan' && !fanOf(robot).options.includes(value as string)) return nothing(409, 'Diese Stufe gibt es nicht.');
      if ((action === 'water' || action === 'route') && !choice(await read(call, roles[action])).options.includes(value as string)) return nothing(409, 'Diese Stufe gibt es nicht.');
    } catch { return nothing(503, 'Der Saugroboter ist nicht erreichbar. Es wurde nichts ausgelöst.'); }
    if ('mode' in data && cleaning) {
      const wanted = modeOptions[mode as string];
      if (!cleaning.options.includes(wanted)) return nothing(409, 'Diese Reinigungsart gibt es bei diesem Gerät nicht.');
      try { if (cleaning.value !== wanted) await service('select/select_option', { entity_id: roles.mode, option: wanted }); }
      catch { return nothing(502, 'Die Reinigungsart ließ sich nicht einstellen. Es wurde nichts gestartet.'); }
    } else if ('mode' in data) {
      if (mode === 'custom') return nothing(409, 'Diese Reinigungsart gibt es bei diesem Gerät nicht.');
      const fan = fanOf(robot), special = ['off', 'custom', 'smart_mode'];
      const pick = (current: VacuumChoice, wanted: string[]) => wanted.find(name => current.options.includes(name));
      const strength = pick(fan, ['balanced', 'standard', 'turbo']), flow = pick(water, ['medium', 'standard', 'moderate', 'low']);
      if ((mode === 'vacuum' && !water.options.includes('off')) || (mode === 'mop' && !fan.options.includes('off'))) return nothing(409, 'Diese Reinigungsart gibt es bei diesem Gerät nicht.');
      try {
        if (mode === 'mop') { if (fan.value !== 'off') await setFan('off'); }
        else if (strength && (mode === 'vacuum' ? special.includes(fan.value ?? 'off') : fan.value === 'off')) await setFan(strength);
        if (mode === 'vacuum') { if (water.value !== 'off') await setWater('off'); }
        else if (flow && (mode === 'mop' ? special.includes(water.value ?? 'off') : water.value === 'off')) await setWater(flow);
      } catch { return nothing(502, 'Die Reinigungsart ließ sich nicht einstellen. Es wurde nichts gestartet.'); }
    }
  }
  try {
    if (action === 'fan') await setFan(value as string);
    else if (action === 'water' || action === 'route') await service('select/select_option', { entity_id: roles[action], option: value });
    else if (action === 'routine') await service('button/press', { entity_id: routines[routine as number] });
    else if (action === 'rooms') await service('vacuum/send_command', { entity_id: entity, command: 'app_segment_clean', params: [{ segments: rooms, repeat: repeat ?? 1 }] });
    else if (action === 'zone') await service('roborock/set_vacuum_zoned_cleaning', { entity_id: entity, ...corners, repeats: repeat ?? 1 });
    else await service(`vacuum/${action === 'start' ? 'start' : simple[action]}`, { entity_id: entity });
    return null;
  } catch { return { status: 502, error: 'Nicht bestätigt; möglicherweise ausgeführt. Bitte am Roboter prüfen.', untouched: false }; }
}

// For the schedule: there is no request, the job was checked when a permitted person queued it.
function connection(config: VacuumConfig): { call: Call; known: Known } | null {
  const origin = trustedHaOrigin(config), known = vacuumEntities(config);
  return origin && known && config.HA_ENABLED === 'true' && config.HA_TOKEN?.trim() && typeof config.HA_VPC?.fetch === 'function' ? { call: caller(config, origin), known } : null;
}
export async function vacuumReadings(config: VacuumConfig): Promise<VacuumReadings | null> {
  const link = connection(config); if (!link?.known.roles.running) return null;
  const { call, known: { roles } } = link;
  try {
    const [robot, running, status] = await Promise.all([read(call, roles.vacuum), read(call, roles.running), roles.status ? read(call, roles.status) : null]);
    return missing.has(robot.state) ? null : { state: robot.state, running: running.state === 'on' ? true : running.state === 'off' ? false : null, status: status?.state ?? null };
  } catch { return null; }
}
export async function startCleaning(config: VacuumConfig, job: RobotJob): Promise<{ error: string; untouched: boolean } | null> {
  const link = connection(config);
  return link && validCommand(job, link.known) ? perform(link.call, link.known, job) : { error: 'Der Auftrag ist nicht mehr gültig.', untouched: false };
}

const queueActions = ['queue', 'unqueue', 'continue_queue'];
async function editQueue(config: VacuumConfig, known: Known, data: Record<string, unknown>): Promise<Response> {
  const { action, job, label, id } = data, now = Date.now(), wanted = action === 'queue' ? ['action', 'job', 'label'] : action === 'unqueue' ? ['action', 'id'] : ['action'];
  if (Object.keys(data).some(key => !wanted.includes(key))) return fail(400, 'Ungültige Anfrage.');
  if (action === 'queue' && (!job || typeof job !== 'object' || Array.isArray(job) || !['start', 'rooms'].includes((job as RobotJob).action) || !validCommand(job as Record<string, unknown>, known) || typeof label !== 'string' || !label.trim() || label.length > 80)) return fail(400, 'Ungültige Anfrage.');
  if (action === 'unqueue' && typeof id !== 'string') return fail(400, 'Ungültige Anfrage.');
  if (!known.roles.running) return fail(503, 'Die Warteschlange ist nicht eingerichtet.');
  let full = false;
  try {
    const queue = await changeQueue(config.DB, current => {
      full = action === 'queue' && current.jobs.length >= queueLimit; if (full) return null;
      if (action === 'queue') return { ...current, since: now, hold: current.jobs.length ? current.hold : null, jobs: [...current.jobs, { id: crypto.randomUUID(), label: (label as string).trim(), job: job as RobotJob }] };
      if (action === 'unqueue') { const jobs = current.jobs.filter(item => item.id !== id); return { ...current, jobs, hold: jobs.length ? current.hold : null }; }
      return { ...current, hold: null };
    }, now);
    if (!queue) return fail(503, 'Die Warteschlange ist nicht eingerichtet.');
  } catch { return fail(503, 'Die Warteschlange ist nicht erreichbar. Es wurde nichts geändert.'); }
  return full ? fail(409, `Es warten schon ${queueLimit} Aufträge.`) : Response.json({ done: true }, { headers });
}

export async function handleVacuumControl(request: Request, config: VacuumConfig, identity: Identity): Promise<Response> {
  const guard = await guardControl(request, config, identity);
  if (guard instanceof Response) return guard;
  const known = vacuumEntities(config);
  if (!known) return fail(503, 'Der Saugroboter ist nicht eingerichtet.');
  if (!mayControl(config, guard.user, known.roles.vacuum)) return fail(403, 'Dein Konto darf den Saugroboter nicht steuern.');
  const data = await readControlBody(request);
  if (data && queueActions.includes(data.action as string)) return editQueue(config, known, data);
  if (!data || !validCommand(data, known)) return fail(400, 'Ungültige Anfrage.');
  const action = data.action as string;
  // Ending a job by hand must not make the next one start; this comes first so that no run slips in between.
  if (action === 'dock' || action === 'stop') await changeQueue(config.DB, queue => queue.jobs.length && !queue.hold ? { ...queue, current: null, hold: 'Angehalten, weil die Reinigung beendet wurde.' } : null).catch(() => null);
  if (starts.includes(action)) await changeQueue(config.DB, queue => queue.jobs.length ? { ...queue, current: { label: 'Der letzte Auftrag', sentAt: Date.now(), seen: false } } : null).catch(() => null);
  const problem = await perform(caller(config, guard.origin), known, data);
  // Kept for the other devices; an unclear start counts, the readings settle it later.
  if (starts.includes(action) && !problem?.untouched) await changeQueue(config.DB, queue => ({ ...queue, plan: planOf(data, Date.now()) })).catch(() => null);
  if ((action === 'dock' || action === 'stop') && !problem) await changeQueue(config.DB, queue => queue.plan ? { ...queue, plan: null } : null).catch(() => null);
  return problem ? fail(problem.status, problem.error) : Response.json({ done: true }, { headers });
}
