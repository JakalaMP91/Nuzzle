import { controlPermissions, guardControl, readControlBody, type LightConfig } from './home-assistant-control.ts';

export type CoffeeConfig = LightConfig & { HA_CONTROL_COFFEE?: string };
type Identity = (request: Request) => Promise<string | null>;
type Reply = { state: string; options: string[] };

const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
// Entities of the GaggiMate integration. Grinding, flushing and cleaning are deliberately missing.
const released = /^(select\.[a-z0-9_]+_(mode|profile)|button\.[a-z0-9_]+_(start|stop)_brew)$/;
const modes = ['Standby', 'Brew', 'Hot Water', 'Steam'];
const unconfirmed = 'Nicht bestätigt; möglicherweise ausgeführt. Bitte an der Maschine prüfen.';

export const coffeePermissions = (config: CoffeeConfig, user: string | null) => controlPermissions(config, user, config.HA_CONTROL_COFFEE, released);
export const isUtilityProfile = (name: string) => /^\[utility\]/i.test(name.trim());
export const selectOptions = (attributes: Record<string, unknown>) => Array.isArray(attributes.options) ? attributes.options.filter((option): option is string => typeof option === 'string' && option.length > 0 && option.length <= 120).slice(0, 100) : [];

export async function handleCoffeeControl(request: Request, config: CoffeeConfig, identity: Identity): Promise<Response> {
  const guard = await guardControl(request, config, identity);
  if (guard instanceof Response) return guard;
  const data = await readControlBody(request);
  if (!data) return fail(400, 'Ungültige Anfrage.');
  const { machine, action, mode, profile } = data, allowed = coffeePermissions(config, guard.user);
  const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 120;
  const target = action === 'mode' ? `select.${machine}_mode` : action === 'profile' ? `select.${machine}_profile` : action === 'start' ? `button.${machine}_start_brew` : action === 'stop' ? `button.${machine}_stop_brew` : '';
  if (typeof machine !== 'string' || !target || !allowed.includes(target) || Object.keys(data).some(key => !['machine', 'action', 'mode', 'profile'].includes(key)) ||
    ('mode' in data) !== (action === 'mode' || action === 'start') || ('mode' in data && !modes.includes(mode as string)) ||
    ('profile' in data) !== (action === 'profile' || (action === 'start' && mode === 'Brew')) || ('profile' in data && (!text(profile) || isUtilityProfile(profile))) ||
    // Steam is heated from here, but its pump is only started at the machine.
    (action === 'start' && mode !== 'Brew' && mode !== 'Hot Water')) return fail(400, 'Ungültige Anfrage.');

  const call = (path: string, method: string, body?: unknown) => config.HA_VPC!.fetch(new URL(path, guard.origin).toString(), { method, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10000), headers: { Authorization: `Bearer ${config.HA_TOKEN}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const read = async (entity: string): Promise<Reply> => {
    const response = await call(`/api/states/${entity}`, 'GET');
    if (!response.ok) throw new Error();
    const body = await response.json() as { entity_id?: unknown; state?: unknown; attributes?: Record<string, unknown> };
    if (body?.entity_id !== entity || typeof body.state !== 'string') throw new Error();
    return { state: body.state, options: selectOptions(body.attributes ?? {}) };
  };
  const status = `sensor.${machine}_status`;

  // Everything up to the service call is read-only, so a failure here surely changed nothing.
  // Stop and standby skip these checks: they must work whatever the readings say.
  if (action !== 'stop' && mode !== 'Standby') {
    try {
      const [running, current, selected] = await Promise.all([read(status), read(`select.${machine}_mode`), action === 'mode' ? null : read(`select.${machine}_profile`)]);
      if (running.state !== 'Idle') return fail(409, 'Die Maschine arbeitet gerade.');
      if (action === 'profile' && !selected!.options.includes(profile as string)) return fail(409, 'Dieses Profil gibt es nicht mehr.');
      if (action === 'start' && (current.state !== mode || (mode === 'Brew' && selected!.state !== profile))) return fail(409, 'Die Maschine wurde inzwischen verstellt. Bitte prüfen und erneut starten.');
    } catch { return fail(503, 'Die Maschine ist nicht erreichbar. Es wurde nichts ausgelöst.'); }
  }
  try {
    const press = action === 'start' || action === 'stop';
    const response = await call(press ? '/api/services/button/press' : '/api/services/select/select_option', 'POST', { entity_id: target, ...(press ? {} : { option: action === 'mode' ? mode : profile }) });
    if (!response.ok) throw new Error();
    for (const delay of [500, 900, 1600, 2500]) {
      await new Promise(resolve => setTimeout(resolve, delay));
      const now = await read(press ? status : target);
      if (action === 'start' ? now.state === (mode === 'Brew' ? 'Brewing' : 'Pouring Water') : action === 'stop' ? now.state === 'Idle' : now.state === (action === 'mode' ? mode : profile)) return Response.json({ done: true }, { headers });
    }
    throw new Error();
  } catch { return fail(502, action === 'stop' ? 'Stopp nicht bestätigt. Bitte sofort an der Maschine stoppen.' : unconfirmed); }
}
