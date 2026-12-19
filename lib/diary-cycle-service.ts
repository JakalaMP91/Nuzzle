import type { Person } from "./diary-model.ts";
import { berlinToday } from "./diary-stats.ts";
import { cycleDay, cycleId, cycleRevision, parseCycleEntry, type CycleEntry, type CycleSnapshot } from "./diary-cycle.ts";
import { futureDiaryDateMessage, isFutureDiaryDate } from "./diary-date.ts";

type Dependencies = {
  db?: Pick<D1Database, "prepare" | "batch">;
  identify: (request: Request) => Promise<Person | null>;
  today?: () => string;
};
type CycleRow = Omit<CycleEntry, "symptoms"> & { symptoms: string };
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Cf-Access-Jwt-Assertion" };
const reply = (value: unknown, status = 200) => Response.json(value, { status, headers });
const problem = (error: string, status: number) => reply({ error }, status);
const unavailable = () => problem("Das Zyklus-Tracking ist momentan nicht erreichbar.", 503);
const conflict = () => problem("Die Angaben wurden geändert, sind deaktiviert oder überschneiden sich. Bitte prüfe den aktuellen Stand.", 409);
const duplicateDay = () => problem("Für dieses Datum gibt es bereits einen Zykluseintrag. Öffne den vorhandenen Eintrag oder wähle ein anderes Datum.", 409);

const setEnabled = `
  INSERT INTO diary_cycle_settings(person, enabled, revision)
  SELECT ?1, ?2, 1
  WHERE (?3 = 0 AND NOT EXISTS (SELECT 1 FROM diary_cycle_settings WHERE person = ?1))
    OR EXISTS (SELECT 1 FROM diary_cycle_settings WHERE person = ?1 AND revision = ?3)
  ON CONFLICT(person) DO UPDATE SET enabled = excluded.enabled, revision = diary_cycle_settings.revision + 1
  RETURNING revision`;

const canSave = `EXISTS (SELECT 1 FROM diary_cycle_settings WHERE person = ?1 AND enabled = 1 AND revision = ?8)
  AND NOT EXISTS (
    SELECT 1 FROM diary_cycle_entry
    WHERE person = ?1 AND id <> ?2 AND starts_on = ?4
  )`;

const insertEntry = `
  INSERT INTO diary_cycle_entry(person, id, kind, starts_on, flow, symptoms, note, revision)
  SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, 1 WHERE ${canSave}
  ON CONFLICT(person, id) DO NOTHING RETURNING id`;

const updateEntry = `
  UPDATE diary_cycle_entry SET kind = ?3, starts_on = ?4, ends_on = NULL, flow = ?5, symptoms = ?6, note = ?7, revision = revision + 1
  WHERE person = ?1 AND id = ?2 AND revision = ?9 AND ${canSave}
  RETURNING id`;

async function snapshot(db: NonNullable<Dependencies["db"]>, person: Person): Promise<CycleSnapshot> {
  const [settings, result] = await db.batch([
    db.prepare(`SELECT enabled, revision, EXISTS (SELECT 1 FROM diary_cycle_entry WHERE person = ?1) AS has_entries
      FROM diary_cycle_settings WHERE person = ?1`).bind(person),
    db.prepare(`SELECT id, revision, kind, starts_on AS start, flow, symptoms, note
      FROM diary_cycle_entry WHERE person = ?1 AND EXISTS (SELECT 1 FROM diary_cycle_settings WHERE person = ?1 AND enabled = 1)
      ORDER BY starts_on DESC, id`).bind(person),
  ]);
  const row = settings.results[0] as { enabled: number; revision: number; has_entries: number } | undefined;
  return {
    person, enabled: row?.enabled === 1, revision: row?.revision ?? 0, hasEntries: row?.has_entries === 1,
    entries: row?.enabled === 1 ? (result.results as CycleRow[]).map(entry => ({ ...entry, symptoms: JSON.parse(entry.symptoms) })) : [],
  };
}

export function createDiaryCycleService({ db, identify, today = berlinToday }: Dependencies) {
  async function GET(request: Request) {
    try {
      const person = await identify(request);
      if (!person) return problem("Für das Zyklus-Tracking ist ein zugeordnetes Nuzzle-Konto erforderlich.", 401);
      return db ? reply(await snapshot(db, person)) : unavailable();
    } catch { return unavailable(); }
  }

  async function POST(request: Request) {
    try {
      const person = await identify(request);
      if (!person) return problem("Für das Zyklus-Tracking ist ein zugeordnetes Nuzzle-Konto erforderlich.", 401);
      if (request.headers.get("origin") !== new URL(request.url).origin) return problem("Ungültiger Ursprung.", 403);
      if (!db) return unavailable();
      if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
        return problem("JSON-Daten erforderlich.", 415);
      const maxBody = 16_000;
      if (Number(request.headers.get("content-length")) > maxBody) return problem("Eintrag zu groß.", 413);
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > maxBody) return problem("Eintrag zu groß.", 413);
      let body;
      try { body = JSON.parse(raw); } catch { return problem("Ungültige Eingabe.", 400); }
      if (!body || typeof body !== "object") return problem("Ungültige Eingabe.", 400);
      if (body.person !== person) return problem("Die Anmeldung wurde geändert. Bitte öffne dein Tagebuch erneut.", 403);

      switch (body.action) {
        case "enabled": {
          if (typeof body.enabled !== "boolean" || !cycleRevision(body.revision)) return problem("Ungültige Einstellung.", 400);
          if (!await db.prepare(setEnabled).bind(person, Number(body.enabled), body.revision).first()) return conflict();
          break;
        }
        case "save": {
          const currentDay = today();
          if (cycleDay(body.entry?.start) && isFutureDiaryDate(body.entry.start, currentDay)) return problem(futureDiaryDateMessage, 400);
          const entry = parseCycleEntry(body.entry, currentDay);
          if (!entry || !cycleRevision(body.settingsRevision)) return problem("Bitte prüfe Datum, Stärke und Notiz.", 400);
          const fields = [person, entry.id, entry.kind, entry.start, entry.flow, JSON.stringify(entry.symptoms), entry.note, body.settingsRevision];
          const statement = entry.revision ? db.prepare(updateEntry).bind(...fields, entry.revision) : db.prepare(insertEntry).bind(...fields);
          if (!await statement.first()) {
            const duplicate = await db.prepare("SELECT 1 FROM diary_cycle_entry WHERE person = ?1 AND starts_on = ?2 AND id <> ?3")
              .bind(person, entry.start, entry.id).first();
            return duplicate ? duplicateDay() : conflict();
          }
          break;
        }
        case "delete": {
          if (!cycleId(body.id) || !cycleRevision(body.revision) || body.revision === 0 || !cycleRevision(body.settingsRevision))
            return problem("Ungültiger Eintrag.", 400);
          const deleted = await db.prepare(`DELETE FROM diary_cycle_entry WHERE person = ?1 AND id = ?2 AND revision = ?3
            AND EXISTS (SELECT 1 FROM diary_cycle_settings WHERE person = ?1 AND enabled = 1 AND revision = ?4) RETURNING id`)
            .bind(person, body.id, body.revision, body.settingsRevision).first();
          if (!deleted) return conflict();
          break;
        }
        case "erase": {
          if (!cycleRevision(body.revision) || body.revision === 0) return problem("Ungültige Einstellung.", 400);
          const [, updated] = await db.batch([
            db.prepare(`DELETE FROM diary_cycle_entry WHERE person = ?1 AND EXISTS (
              SELECT 1 FROM diary_cycle_settings WHERE person = ?1 AND revision = ?2
            )`).bind(person, body.revision),
            db.prepare("UPDATE diary_cycle_settings SET revision = revision + 1 WHERE person = ?1 AND revision = ?2 RETURNING revision")
              .bind(person, body.revision),
          ]);
          if (!updated.results.length) return conflict();
          break;
        }
        default: return problem("Ungültige Änderung.", 400);
      }
      return reply(await snapshot(db, person));
    } catch (error) {
      if (error instanceof Error && /UNIQUE constraint failed: diary_cycle_entry\.person, diary_cycle_entry\.starts_on/i.test(error.message)) return duplicateDay();
      return unavailable();
    }
  }
  return { GET, POST };
}
