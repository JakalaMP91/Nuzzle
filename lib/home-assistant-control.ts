type VpcService = { fetch(resource: string, init: RequestInit): Promise<Response> };
export type LightConfig = { APP_CONTROL_ORIGIN?: string; HA_TRUSTED_ORIGIN?: string; HA_ENABLED?: string; HA_URL?: string; HA_TOKEN?: string; HA_ALLOWED_ENTITIES?: string; HA_CONTROL_LIGHTS?: string; HA_CONTROL_USERS?: string; HA_VPC?: VpcService };
type Identity = (request: Request) => Promise<string | null>;
const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });

function canonicalOrigin(value: string | undefined, httpsOnly = false): URL | null {
  try {
    const url = new URL(value ?? '');
    if (url.origin !== value || !['http:', 'https:'].includes(url.protocol) || (httpsOnly && url.protocol !== 'https:') || url.username || url.password) return null;
    return url;
  } catch { return null; }
}

export function trustedHaOrigin(config: LightConfig): URL | null {
  const trusted = canonicalOrigin(config.HA_TRUSTED_ORIGIN);
  try {
    const target = new URL(config.HA_URL ?? '');
    if (!trusted || target.origin !== trusted.origin || target.username || target.password || target.pathname !== '/' || target.search || target.hash) return null;
    return trusted;
  } catch { return null; }
}

export function lightPermissions(config: LightConfig, user: string | null): string[] {
  const list = (value?: string) => (value ?? '').split(',').map(s => s.trim());
  const users = list(config.HA_CONTROL_USERS);
  const lights = list(config.HA_CONTROL_LIGHTS);
  const readable = list(config.HA_ALLOWED_ENTITIES);
  if (!user || users.length > 50 || !users.every(s => /^[^\s,@]+@[^\s,@]+$/.test(s)) || new Set(users.map(s => s.toLowerCase())).size !== users.length || !users.some(s => s.toLowerCase() === user.toLowerCase()) || lights.length > 50 || readable.length > 50 || !readable.every(s => /^[a-z0-9_]+\.[a-z0-9_]+$/.test(s)) || new Set(readable).size !== readable.length || !lights.every(s => /^light\.[a-z0-9_]+$/.test(s) && readable.includes(s)) || new Set(lights).size !== lights.length) return [];
  return lights;
}

export async function handleLightControl(request: Request, config: LightConfig, identity: Identity): Promise<Response> {
  const user = await identity(request);
  if (!user) return fail(401, 'Nicht angemeldet oder kein Zugriff.');
  const app = canonicalOrigin(config.APP_CONTROL_ORIGIN, true);
  if (!app) return fail(503, 'Steuerung nicht eingerichtet.');
  const requestUrl = new URL(request.url);
  const host = request.headers.get('host');
  if (request.method !== 'POST' || requestUrl.origin !== app.origin || request.headers.get('origin') !== app.origin || !host || host.toLowerCase() !== app.host || request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return fail(403, 'Anfrage nicht erlaubt.');
  const origin = trustedHaOrigin(config);
  if (!origin || config.HA_ENABLED !== 'true' || !config.HA_TOKEN?.trim() || typeof config.HA_VPC?.fetch !== 'function') return fail(503, 'Steuerung nicht eingerichtet.');
  let body: unknown;
  try {
    if (Number(request.headers.get('content-length') ?? 0) > 1024 || !request.body) throw new Error();
    const reader = request.body.getReader(); let size = 0; const chunks: Uint8Array[] = [];
    for (;;) { const {done,value} = await reader.read(); if (done) break; size += value.length; if (size > 1024) { await reader.cancel(); throw new Error(); } chunks.push(value); }
    const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return fail(400, 'Ungültige Anfrage.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'Ungültige Anfrage.');
  const data = body as Record<string, unknown>;
  if (Object.keys(data).some(k => !['entity_id','action','brightness'].includes(k)) || typeof data.entity_id !== 'string' || !lightPermissions(config, user).includes(data.entity_id) || !['on','off'].includes(data.action as string) || ('brightness' in data && (data.action !== 'on' || !Number.isInteger(data.brightness) || (data.brightness as number) < 1 || (data.brightness as number) > 255))) return fail(400, 'Ungültige Anfrage.');
  const entity = data.entity_id;
  try {
    const init = { headers: { Authorization: `Bearer ${config.HA_TOKEN}` }, redirect: 'manual' as const, signal: AbortSignal.timeout(5000), cache: 'no-store' as const };
    const result = await config.HA_VPC!.fetch(new URL(`/api/services/light/turn_${data.action}`, origin).toString(), { ...init, method: 'POST', headers: { ...init.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ entity_id: entity, ...('brightness' in data ? {brightness:data.brightness} : {}) }) });
    if (!result.ok) throw new Error();
    const stateResponse = await config.HA_VPC!.fetch(new URL(`/api/states/${entity}`, origin).toString(), { ...init, signal: AbortSignal.timeout(5000), method: 'GET' });
    if (!stateResponse.ok) throw new Error();
    const state: unknown = await stateResponse.json();
    if (!state || typeof state !== 'object' || !('entity_id' in state) || state.entity_id !== entity || !('state' in state) || state.state !== data.action) throw new Error();
    const attributes = 'attributes' in state && state.attributes && typeof state.attributes === 'object' ? state.attributes as Record<string, unknown> : {};
    const brightness = attributes.brightness;
    if ('brightness' in data && brightness !== data.brightness) throw new Error();
    return Response.json({ entity_id: entity, state: state.state, ...(Number.isInteger(brightness) && (brightness as number) >= 1 && (brightness as number) <= 255 ? { brightness } : {}) }, { headers });
  } catch { return fail(502, 'Steuerung nicht bestätigt; möglicherweise ausgeführt. Bitte aktualisieren.'); }
}
