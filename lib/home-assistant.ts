import { lightPermissions, trustedHaOrigin } from './home-assistant-control.ts';
import { coffeePermissions, selectOptions, type CoffeeConfig } from './home-assistant-coffee.ts';
import { mediaInfo, mediaPermissions, type MediaConfig } from './home-assistant-media.ts';
import { weatherInfo } from './weather.ts';
type Identity = (request: Request) => Promise<string | null>;
type VpcService = { fetch(resource: string, init: RequestInit): Promise<Response> };
type Config = MediaConfig & CoffeeConfig & { HA_VPC?: VpcService };
const headers = { "Cache-Control": "no-store" };
const dimModes = new Set(['brightness', 'color_temp', 'hs', 'xy', 'rgb', 'rgbw', 'rgbww', 'white']);
const modes = new Set(['unknown', 'onoff', ...dimModes]);
function canDim(attributes: Record<string, unknown>): boolean {
  if ('supported_color_modes' in attributes) {
    const value = attributes.supported_color_modes;
    return Array.isArray(value) && value.length > 0 && value.every(mode => typeof mode === 'string' && modes.has(mode)) && value.some(mode => dimModes.has(mode));
  }
  const features = attributes.supported_features;
  return typeof features === 'number' && Number.isSafeInteger(features) && features >= 0 && (features & 1) === 1;
}

export async function handleHomeAssistantStates(request: Request, config: Config, identity: Identity): Promise<Response> {
  const user = await identity(request);
  if (!user) return Response.json({ error: "Nicht angemeldet oder kein Zugriff." }, { status: 401, headers });
  const controllable = [...lightPermissions(config, user), ...mediaPermissions(config, user), ...coffeePermissions(config, user)];
  const origin = trustedHaOrigin(config);
  if (!origin) {
    return Response.json({ error: "Home Assistant ist nicht eingerichtet." }, { status: 503, headers });
  }
  const allowed = (config.HA_ALLOWED_ENTITIES ?? "").split(",").map((id) => id.trim());
  if (config.HA_ENABLED !== "true" || typeof config.HA_VPC?.fetch !== "function" || !config.HA_TOKEN?.trim() || allowed.length > 50 || allowed.some((id) => !/^[a-z0-9_]+\.[a-z0-9_]+$/.test(id)) || new Set(allowed).size !== allowed.length) {
    return Response.json({ error: "Home Assistant ist nicht eingerichtet." }, { status: 503, headers });
  }
  // Buttons have no state worth reading; every saved request counts against the Worker limit.
  const ids = allowed.filter(id => !id.startsWith('button.')), buttons = allowed.filter(id => id.startsWith('button.')).map(id => ({ entity_id: id, state: 'unknown', ...(controllable.includes(id) ? { controllable: true } : {}) }));
  try {
    // A single missing device must not hide all others.
    const results = await Promise.allSettled(ids.map(async (id) => {
      const response = await config.HA_VPC!.fetch(new URL(`/api/states/${id}`, origin).toString(), {
        method: "GET", headers: { Authorization: `Bearer ${config.HA_TOKEN}` }, redirect: "manual", signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error();
      const body: unknown = await response.json();
      if (!body || typeof body !== "object" || !("entity_id" in body) || body.entity_id !== id || !("state" in body) || typeof body.state !== "string" || body.state.length > 255) throw new Error();
      const attributes = 'attributes' in body && body.attributes && typeof body.attributes === 'object' ? body.attributes as Record<string, unknown> : {};
      const brightness = attributes.brightness;
      return { entity_id: id, state: body.state, ...(controllable.includes(id) ? { controllable: true } : {}), ...(id.startsWith('light.') && canDim(attributes) ? { can_dim: true } : {}), ...(id.startsWith('light.') && Number.isInteger(brightness) && (brightness as number) >= 1 && (brightness as number) <= 255 ? { brightness } : {}), ...(id.startsWith('media_player.') ? { media: mediaInfo(attributes) } : {}), ...(id.startsWith('weather.') && weatherInfo(attributes) ? { weather: weatherInfo(attributes) } : {}), ...(id.startsWith('select.') ? { options: selectOptions(attributes) } : {}) };
    }));
    if (results.every(result => result.status === 'rejected')) throw new Error();
    const states = results.map((result, index) => result.status === 'fulfilled' ? result.value : { entity_id: ids[index], state: 'unavailable' });
    return Response.json({ states: [...states, ...buttons] }, { headers });
  } catch {
    return Response.json({ error: "Home Assistant ist nicht erreichbar." }, { status: 502, headers });
  }
}
