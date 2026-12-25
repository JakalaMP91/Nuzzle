import { validAnchors, type DashboardAnchor } from './dashboard-anchors.ts';

// Each part holds 750,000 bytes as base64, well below D1's 2 MB row limit.
export const partBytes = 750_000;
export const maxModelBytes = 30_000_000;
export type SharedModel = { id: string; name: string; size: number };
export type SharedState = { revision: number; model: SharedModel | null; anchors: DashboardAnchor[] };
type Dependencies = { db?: Pick<D1Database, 'prepare' | 'batch'>; identify: (request: Request) => Promise<string | null> };
type Row = { revision: number; model: string | null; anchors: string };
const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
const idPattern = /^[a-f0-9]{64}$/;
export const partCount = (size: number) => Math.ceil(size / partBytes);
const encodedLength = (size: number) => Math.floor(size / partBytes) * (partBytes / 3 * 4) + Math.ceil(size % partBytes / 3) * 4;

function validModel(value: unknown): value is SharedModel {
  if (!value || typeof value !== 'object') return false;
  const model = value as Record<string, unknown>;
  return typeof model.id === 'string' && idPattern.test(model.id) && typeof model.name === 'string' && model.name.length > 0 && model.name.length <= 200 && Number.isInteger(model.size) && (model.size as number) > 0 && (model.size as number) <= maxModelBytes;
}
function toState(row: Row): SharedState {
  const model: unknown = row.model ? JSON.parse(row.model) : null, anchors: unknown = JSON.parse(row.anchors);
  if ((model !== null && !validModel(model)) || !validAnchors(anchors)) throw new Error('Invalid dashboard state');
  return { revision: row.revision, model, anchors };
}

export function createDashboardSyncService({ db, identify }: Dependencies) {
  async function guarded(request: Request, write: boolean, run: (db: NonNullable<Dependencies['db']>) => Promise<Response>) {
    if (!await identify(request)) return fail(401, 'Nicht angemeldet oder kein Zugriff.');
    if (write && request.headers.get('origin') !== new URL(request.url).origin) return fail(403, 'Ungültiger Ursprung.');
    if (!db) return fail(503, 'Datenbank ist nicht eingerichtet.');
    try { return await run(db); } catch { return fail(503, 'Der gemeinsame Modellspeicher ist nicht verfügbar.'); }
  }
  const partAddress = (request: Request) => {
    const url = new URL(request.url), model = url.searchParams.get('model') ?? '', part = url.searchParams.get('part') ?? '';
    return idPattern.test(model) && /^\d{1,2}$/.test(part) && Number(part) < partCount(maxModelBytes) ? { model, part: Number(part) } : null;
  };
  const read = async (database: NonNullable<Dependencies['db']>) => {
    const row = await database.prepare('SELECT revision, model, anchors FROM dashboard_state WHERE id = 1').first<Row>();
    if (!row) throw new Error('Dashboard state missing');
    return toState(row);
  };

  const GET = (request: Request) => guarded(request, false, async database => {
    if (!new URL(request.url).searchParams.has('model')) return Response.json(await read(database), { headers });
    const address = partAddress(request); if (!address) return fail(400, 'Ungültige Anfrage.');
    const row = await database.prepare('SELECT content FROM dashboard_model_chunk WHERE model_id = ? AND part = ?').bind(address.model, address.part).first<{ content: string }>();
    return row ? new Response(row.content, { headers: { ...headers, 'Content-Type': 'text/plain', 'X-Content-Type-Options': 'nosniff' } }) : fail(404, 'Modellteil fehlt.');
  });

  const PUT = (request: Request) => guarded(request, true, async database => {
    const address = partAddress(request); if (!address) return fail(400, 'Ungültige Anfrage.');
    const limit = partBytes / 3 * 4;
    if (Number(request.headers.get('content-length') ?? 0) > limit) return fail(413, 'Modellteil ist zu groß.');
    const content = await request.text();
    if (!content || content.length > limit || content.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) return fail(400, 'Ungültiger Modellteil.');
    // Bound what abandoned uploads can occupy; activation removes all leftovers.
    const used = await database.prepare('SELECT COUNT(*) AS count FROM dashboard_model_chunk WHERE model_id <> ?').bind(address.model).first<{ count: number }>();
    if ((used?.count ?? 0) > 2 * partCount(maxModelBytes)) await database.prepare("DELETE FROM dashboard_model_chunk WHERE model_id <> ? AND model_id <> COALESCE((SELECT json_extract(model, '$.id') FROM dashboard_state WHERE id = 1), '')").bind(address.model).run();
    await database.prepare('INSERT INTO dashboard_model_chunk (model_id, part, content) VALUES (?, ?, ?) ON CONFLICT(model_id, part) DO UPDATE SET content = excluded.content').bind(address.model, address.part, content).run();
    return Response.json({ stored: true }, { headers });
  });

  const POST = (request: Request) => guarded(request, true, async database => {
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return fail(415, 'Ungültiges Format.');
    const raw = await request.text(); if (raw.length > 60_000) return fail(413, 'Anfrage ist zu groß.');
    let body: { revision?: unknown; model?: unknown; anchors?: unknown };
    try { body = JSON.parse(raw); } catch { return fail(400, 'Ungültige Anfrage.'); }
    if (!body || typeof body !== 'object' || !Number.isInteger(body.revision) || !validAnchors(body.anchors) || (body.model !== null && !validModel(body.model)) || (body.model === null && body.anchors.length)) return fail(400, 'Ungültige Anfrage.');
    const model = body.model;
    if (model) {
      const stored = await database.prepare('SELECT COUNT(*) AS count, MAX(part) AS last, SUM(LENGTH(content)) AS length FROM dashboard_model_chunk WHERE model_id = ?').bind(model.id).first<{ count: number; last: number; length: number }>();
      if (stored?.count !== partCount(model.size) || stored.last !== stored.count - 1 || stored.length !== encodedLength(model.size)) return fail(422, 'Das Modell ist nicht vollständig hochgeladen.');
    }
    const row = await database.prepare('UPDATE dashboard_state SET revision = revision + 1, model = ?, anchors = ?, updated_at = ? WHERE id = 1 AND revision = ? RETURNING revision, model, anchors')
      .bind(model ? JSON.stringify({ id: model.id, name: model.name, size: model.size }) : null, JSON.stringify(body.anchors), Date.now(), body.revision).first<Row>();
    if (!row) return fail(409, 'Auf einem anderen Gerät geändert.');
    await database.prepare("DELETE FROM dashboard_model_chunk WHERE model_id <> COALESCE((SELECT json_extract(model, '$.id') FROM dashboard_state WHERE id = 1), '')").run();
    return Response.json(toState(row), { headers });
  });
  return { GET, PUT, POST };
}
