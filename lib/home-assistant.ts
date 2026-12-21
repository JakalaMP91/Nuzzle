type Identity = (request: Request) => Promise<string | null>;
type VpcService = { fetch(resource: string, init: RequestInit): Promise<Response> };
type Config = { HA_ENABLED?: string; HA_URL?: string; HA_TOKEN?: string; HA_ALLOWED_ENTITIES?: string; HA_VPC?: VpcService };
const headers = { "Cache-Control": "no-store" };

export async function handleHomeAssistantStates(request: Request, config: Config, identity: Identity): Promise<Response> {
  if (!await identity(request)) return Response.json({ error: "Nicht angemeldet oder kein Zugriff." }, { status: 401, headers });
  let origin: URL;
  try {
    origin = new URL(config.HA_URL ?? "");
    if (!/^(http:|https:)$/.test(origin.protocol) || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error();
  } catch {
    return Response.json({ error: "Home Assistant ist nicht eingerichtet." }, { status: 503, headers });
  }
  const ids = (config.HA_ALLOWED_ENTITIES ?? "").split(",").map((id) => id.trim());
  if (config.HA_ENABLED !== "true" || typeof config.HA_VPC?.fetch !== "function" || !config.HA_TOKEN?.trim() || ids.length > 50 || ids.some((id) => !/^[a-z0-9_]+\.[a-z0-9_]+$/.test(id)) || new Set(ids).size !== ids.length) {
    return Response.json({ error: "Home Assistant ist nicht eingerichtet." }, { status: 503, headers });
  }
  try {
    const states = await Promise.all(ids.map(async (id) => {
      const response = await config.HA_VPC!.fetch(new URL(`/api/states/${id}`, origin).toString(), {
        method: "GET", headers: { Authorization: `Bearer ${config.HA_TOKEN}` }, redirect: "manual", signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error();
      const body: unknown = await response.json();
      if (!body || typeof body !== "object" || !("entity_id" in body) || body.entity_id !== id || !("state" in body) || typeof body.state !== "string" || body.state.length > 255) throw new Error();
      return { entity_id: id, state: body.state };
    }));
    return Response.json({ states }, { headers });
  } catch {
    return Response.json({ error: "Home Assistant ist nicht erreichbar." }, { status: 502, headers });
  }
}
