import { diaryUniqueKey, parseDiaryEntry, partnerOf, shareableKinds, type Entry, type Kind, type Person } from "./diary-model.ts";
import { commentAuthorForEmail } from "./household-identity.ts";
import { maxMedicationPresets, medicationPresets, partnerMedicationPreset } from "./diary-medication.ts";
import { colorForSymptom } from "./diary-symptom-colors.ts";
import { isActivityKind } from "./diary-activity.ts";
import { diaryEntryHasFutureDate, futureDiaryDateMessage } from "./diary-date.ts";
import { berlinToday } from "./diary-stats.ts";

type Dependencies = {
  db?: Pick<D1Database, "prepare" | "batch">;
  identify: (request: Request) => Promise<Person | null>;
  today?: () => string;
};
type Sharing = { person: Person; shared: string; allow_partner_meals: number; allow_partner_medications: number; allow_partner_symptoms: number; revision: number };
type EntryRow = Omit<Entry, "data"> & { data: string; created_by: Person; paired: number };
const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie, Cf-Access-Jwt-Assertion" };
const reply = (value: unknown, status = 200) => Response.json(value, { status, headers });
const problem = (message: string, status: number) => reply({ error: message }, status);
const unavailable = () => problem("Das Tagebuch ist momentan nicht erreichbar. Bitte erneut versuchen.", 503);
const conflict = () => problem("Eintrag oder Freigabe wurde geändert. Bitte den aktuellen Stand prüfen.", 409);

// The signed, allowlisted address must have one explicit mapping. A person
// may sign in with more than one configured address.
export function diaryPersonForEmail(email: string | null, configuration: string | undefined): Person | null {
  return commentAuthorForEmail(email, configuration);
}

const readEntries = `
  SELECT e.id, e.person, e.kind, e.at, e.title, e.data, e.revision, e.created_by,
    CASE WHEN e.kind = 'meal' AND e.person = ?1 THEN EXISTS (
      SELECT 1 FROM diary_entry AS p WHERE p.person = ?2 AND p.kind = 'meal' AND p.deleted = 0
        AND COALESCE(json_extract(p.data,'$.groupId'),p.id) = COALESCE(json_extract(e.data,'$.groupId'),e.id)
    ) ELSE 0 END AS paired
  FROM diary_entry AS e
  WHERE e.deleted = 0 AND (e.person = ?1 OR EXISTS (
    SELECT 1 FROM diary_sharing AS s, json_each(s.shared) AS allowed
    WHERE s.person = e.person AND allowed.value = e.kind
  ))
  UNION ALL
  SELECT e.id, e.person, 'stool', e.at, 'Stuhlgang', e.data, e.revision, e.person, 0
  FROM diary_stool_entry AS e
  WHERE e.deleted = 0 AND (e.person = ?1 OR EXISTS (
    SELECT 1 FROM diary_sharing AS s, json_each(s.shared) AS allowed
    WHERE s.person = e.person AND allowed.value = 'stool'
  ))
  UNION ALL
  SELECT e.id, e.person, e.kind, e.at, e.title, e.data, e.revision, e.person, 0
  FROM diary_activity_entry AS e
  WHERE e.deleted = 0 AND (e.person = ?1 OR EXISTS (
    SELECT 1 FROM diary_sharing AS s, json_each(s.shared) AS allowed
    WHERE s.person = e.person AND allowed.value = e.kind
  ))
  ORDER BY at DESC, id`;

// All rows pass the same permission/revision check inside one SQLite write.
// Thus revoking access, editing either portion, or a duplicate active symptom
// cannot produce a half-saved batch or overwrite an unseen revision. An exact
// retry after a lost response may acknowledge an unchanged entry.
const guardedInputs = `
  WITH incoming AS (
    SELECT json_extract(value,'$.id') AS id, json_extract(value,'$.person') AS person,
      json_extract(value,'$.kind') AS kind, json_extract(value,'$.at') AS at,
      json_extract(value,'$.title') AS title, json_extract(value,'$.data') AS data,
      json_extract(value,'$.revision') AS revision, json_extract(value,'$.uniqueKey') AS unique_key
    FROM json_each(?1)
  ), save_retries AS (
    SELECT i.id FROM incoming AS i JOIN diary_entry AS e ON e.id = i.id
    WHERE ?3 = 'save' AND i.kind IN ('meal', 'medication', 'symptom')
      AND e.revision = i.revision + 1 AND e.deleted = 0
      AND ((i.revision = 0 AND e.created_by = ?2) OR (i.revision > 0 AND i.person = ?2 AND i.kind = 'meal'))
      AND e.person = i.person AND e.kind = i.kind
      AND e.at = i.at AND e.title = i.title AND e.data = i.data
  ), invalid AS (
    SELECT 1 FROM incoming AS i
    LEFT JOIN diary_entry AS e ON e.id = i.id
    LEFT JOIN diary_sharing AS s ON s.person = i.person
    WHERE EXISTS (SELECT 1 FROM diary_stool_entry AS stool WHERE stool.id = i.id)
      OR EXISTS (SELECT 1 FROM diary_activity_entry AS activity WHERE activity.id = i.id) OR NOT (
      (i.person = ?2 OR (
        ((i.kind = 'meal' AND COALESCE(s.allow_partner_meals,1) = 1) OR
          (i.kind = 'medication' AND COALESCE(s.allow_partner_medications,1) = 1) OR
          (i.kind = 'symptom' AND COALESCE(s.allow_partner_symptoms,0) = 1)) AND
        (e.id IS NULL OR (e.created_by = ?2 AND (
          (?3 = 'delete' AND e.revision = 1) OR i.id IN (SELECT id FROM save_retries) OR EXISTS (
            SELECT 1 FROM json_each(s.shared) WHERE value = i.kind
          )
        )))
      )) AND (
        (e.id IS NULL AND i.revision = 0 AND ?3 = 'save') OR i.id IN (SELECT id FROM save_retries) OR
        (e.id IS NOT NULL AND i.person = e.person AND i.kind = e.kind AND i.revision = e.revision
          AND ((?3 = 'restore' AND e.deleted = 1) OR (?3 != 'restore' AND e.deleted = 0)))
      ) AND NOT (
        ?3 = 'save' AND i.kind = 'meal' AND json_type(i.data,'$.groupId') = 'text' AND EXISTS (
          SELECT 1 FROM diary_entry AS linked
          WHERE linked.person = i.person AND linked.kind = 'meal' AND linked.deleted = 0 AND linked.id <> i.id
            AND COALESCE(json_extract(linked.data,'$.groupId'),linked.id) = json_extract(i.data,'$.groupId')
        )
      )
    )
  )`;

const writeEntries = guardedInputs + `
  INSERT INTO diary_entry(id, person, kind, at, title, data, revision, created_by, unique_key)
  SELECT id, person, kind, at, title, data, 1, ?2, unique_key
  FROM incoming WHERE NOT EXISTS (SELECT 1 FROM invalid)
  ON CONFLICT(id) DO UPDATE SET at = excluded.at, title = excluded.title, data = excluded.data,
    unique_key = excluded.unique_key, revision = diary_entry.revision + (id NOT IN (SELECT id FROM save_retries)), deleted = 0
  RETURNING id`;

// Retain only the identifier, access metadata and revision. The caller holds the
// short-lived undo copy in memory; deleted notes and symptoms are not archived.
const deleteEntries = guardedInputs + `
  UPDATE diary_entry SET deleted = 1, revision = revision + 1, at = '', title = '', data = '{}', unique_key = NULL
  WHERE id IN (SELECT id FROM incoming) AND NOT EXISTS (SELECT 1 FROM invalid)
  RETURNING id`;

const saveStool = `
  INSERT INTO diary_stool_entry(id, person, at, data, revision)
  SELECT ?1, ?2, ?3, ?4, 1
  WHERE NOT EXISTS (SELECT 1 FROM diary_entry WHERE id = ?1)
    AND NOT EXISTS (SELECT 1 FROM diary_activity_entry WHERE id = ?1) AND (
    (?5 = 0 AND ?6 = 'save' AND NOT EXISTS (SELECT 1 FROM diary_stool_entry WHERE id = ?1)) OR EXISTS (
      SELECT 1 FROM diary_stool_entry WHERE id = ?1 AND person = ?2 AND revision = ?5 AND deleted = (?6 = 'restore')
    )
  )
  ON CONFLICT(id) DO UPDATE SET at = excluded.at, data = excluded.data, revision = diary_stool_entry.revision + 1, deleted = 0
  RETURNING id`;

const deleteStool = `
  UPDATE diary_stool_entry SET at = '', data = '{}', revision = revision + 1, deleted = 1
  WHERE id = ?1 AND person = ?2 AND revision = ?3 AND deleted = 0 RETURNING id`;

const saveActivity = `
  INSERT INTO diary_activity_entry(id, person, kind, at, title, data, revision)
  SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1
  WHERE NOT EXISTS (SELECT 1 FROM diary_entry WHERE id = ?1)
    AND NOT EXISTS (SELECT 1 FROM diary_stool_entry WHERE id = ?1) AND (
      (?7 = 0 AND ?8 = 'save' AND NOT EXISTS (SELECT 1 FROM diary_activity_entry WHERE id = ?1)) OR EXISTS (
        SELECT 1 FROM diary_activity_entry WHERE id = ?1 AND person = ?2 AND kind = ?3 AND revision = ?7 AND deleted = (?8 = 'restore')
      )
    )
  ON CONFLICT(id) DO UPDATE SET at = excluded.at, title = excluded.title, data = excluded.data,
    revision = diary_activity_entry.revision + 1, deleted = 0
  RETURNING id`;

const deleteActivity = `
  UPDATE diary_activity_entry SET at = '', title = '', data = '{}', revision = revision + 1, deleted = 1
  WHERE id = ?1 AND person = ?2 AND kind = ?3 AND revision = ?4 AND deleted = 0 RETURNING id`;

const writeSharing = `
  INSERT INTO diary_sharing(person, shared, allow_partner_meals, allow_partner_medications, allow_partner_symptoms, revision)
  SELECT ?1, ?2, ?3, COALESCE(?4,1), COALESCE(?5,0), 1 WHERE
    (?6 = 0 AND NOT EXISTS (SELECT 1 FROM diary_sharing WHERE person = ?1)) OR
    EXISTS (SELECT 1 FROM diary_sharing WHERE person = ?1 AND revision = ?6)
  ON CONFLICT(person) DO UPDATE SET shared = excluded.shared,
    allow_partner_meals = excluded.allow_partner_meals,
    allow_partner_medications = COALESCE(?4,diary_sharing.allow_partner_medications),
    allow_partner_symptoms = COALESCE(?5,diary_sharing.allow_partner_symptoms), revision = diary_sharing.revision + 1
  RETURNING revision`;

export function createDiaryService({ db, identify, today = berlinToday }: Dependencies) {
  async function GET(request: Request) {
    try {
      const person = await identify(request);
      if (!person) return problem("Für dein Tagebuch ist ein zugeordnetes Nuzzle-Konto erforderlich.", 401);
      if (!db) return unavailable();
      const partner = partnerOf(person);
      const [rows, permissions, profiles] = await db.batch([
        db.prepare(readEntries).bind(person, partner),
        db.prepare("SELECT person, shared, allow_partner_meals, allow_partner_medications, allow_partner_symptoms, revision FROM diary_sharing"),
        db.prepare("SELECT person, data FROM diary_entry WHERE kind = 'profile' AND deleted = 0"),
      ]);
      const settings = permissions.results as Sharing[];
      const own = settings.find(row => row.person === person);
      const other = settings.find(row => row.person === partner);
      const canWritePartnerMeals = other?.allow_partner_meals !== 0;
      const canWritePartnerMedications = other?.allow_partner_medications !== 0;
      const canWritePartnerSymptoms = other?.allow_partner_symptoms === 1;
      const profile = new Map((profiles.results as Pick<EntryRow, "person" | "data">[]).map(row => [row.person, JSON.parse(row.data)]));
      const entries = (rows.results as EntryRow[]).map(({ data, created_by, paired, ...entry }) => ({
        ...entry, data: JSON.parse(data),
        editable: entry.person === person || created_by === person && (
          entry.kind === "meal" && canWritePartnerMeals || entry.kind === "medication" && canWritePartnerMedications ||
          entry.kind === "symptom" && canWritePartnerSymptoms),
        ...(paired === 1 && { pairedMeal: true }),
        ...(entry.kind === "symptom" && { symptomColor: colorForSymptom(profile.get(entry.person)?.symptomColors, entry.title) }),
      }));
      return reply({ person, partner, entries, shared: JSON.parse(own?.shared ?? "[]"),
        partnerShared: JSON.parse(other?.shared ?? "[]"), sharingRevision: own?.revision ?? 0,
        allowPartnerMeals: own?.allow_partner_meals !== 0, canWritePartnerMeals,
        allowPartnerMedications: own?.allow_partner_medications !== 0, canWritePartnerMedications,
        allowPartnerSymptoms: own?.allow_partner_symptoms === 1, canWritePartnerSymptoms,
        partnerMedicationPresets: canWritePartnerMedications ? medicationPresets(profile.get(partner)?.medicationPresets).map(partnerMedicationPreset) : [],
      });
    } catch { return unavailable(); }
  }

  async function POST(request: Request) {
    try {
      const person = await identify(request);
      if (!person) return problem("Nicht angemeldet oder keinem persönlichen Tagebuch zugeordnet.", 401);
      if (request.headers.get("origin") !== new URL(request.url).origin) return problem("Ungültiger Ursprung.", 403);
      if (!db) return unavailable();
      if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
        return problem("JSON-Daten erforderlich.", 415);
      const limit = 256_000;
      if (Number(request.headers.get("content-length")) > limit) return problem("Eintrag zu groß.", 413);
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > limit) return problem("Eintrag zu groß.", 413);
      let body;
      try { body = JSON.parse(raw); } catch { return problem("Ungültige Eingabe.", 400); }
      if (!body || typeof body !== "object") return problem("Ungültige Eingabe.", 400);
      if (body.action === "sharing") {
        const { shared, allowPartnerMeals, allowPartnerMedications, allowPartnerSymptoms, revision = 0 } = body;
        if (!Array.isArray(shared) || !shared.every(kind => shareableKinds.includes(kind))
          || typeof allowPartnerMeals !== "boolean" || allowPartnerMedications !== undefined && typeof allowPartnerMedications !== "boolean"
          || allowPartnerSymptoms !== undefined && typeof allowPartnerSymptoms !== "boolean"
          || !Number.isSafeInteger(revision) || revision < 0)
          return problem("Ungültige Freigabe.", 400);
        const result = await db.prepare(writeSharing).bind(person, JSON.stringify([...new Set<Kind>(shared)]),
          allowPartnerMeals ? 1 : 0, allowPartnerMedications === undefined ? null : Number(allowPartnerMedications),
          allowPartnerSymptoms === undefined ? null : Number(allowPartnerSymptoms), revision).first();
        return result ? reply({ ok: true }) : conflict();
      }
      if (!["save", "delete", "restore"].includes(body.action) || !Array.isArray(body.entries)
        || !body.entries.length || body.entries.length > 2 + 2 * maxMedicationPresets) return problem("Ungültige Änderung.", 400);
      const entries: Entry[] = [];
      const currentDay = today();
      for (const candidate of body.entries) {
        const entry = parseDiaryEntry(candidate);
        if (!entry || entries.some(prior => prior.id === entry.id)) return problem("Bitte die Angaben prüfen.", 400);
        if (entry.person !== person && !["meal", "medication", "symptom"].includes(entry.kind)) return problem("Diese Angabe ist persönlich.", 403);
        if (body.action === "save" && shareableKinds.includes(entry.kind) && diaryEntryHasFutureDate(entry, currentDay))
          return problem(futureDiaryDateMessage, 400);
        entries.push(entry);
      }
      const [first, second] = entries;
      const pairedEntries = body.action === "save" && entries.length === 2 && first.kind === second.kind &&
        first.person !== second.person && first.at === second.at && first.title === second.title &&
        entries.every(row => row.revision === 0) &&
        (first.kind === "symptom" || first.kind === "medication" && entries.every(row => row.data.mealId == null));
      if (entries.length > 1 && !pairedEntries) {
        const meals = entries.filter(row => row.kind === "meal");
        const related = entries.filter(row => row.kind !== "meal");
        const pairedMeals = meals.length === 2 && meals[0].person !== meals[1].person
          && typeof meals[0].data.groupId === "string" && meals[0].data.groupId === meals[1].data.groupId;
        const validIntakes = related.length === 0 || body.action !== "restore" && related.every(row =>
          row.kind === "medication" && row.revision === (body.action === "save" ? 0 : 1) &&
          meals.some(meal => row.person === meal.person && row.at === meal.at && row.data.mealId === meal.id &&
            typeof row.data.presetId === "string" && /^[a-zA-Z0-9-]{1,48}$/.test(row.data.presetId) && row.id === meal.id + ":med:" + row.data.presetId));
        if (!(meals.length === 1 || pairedMeals) || !validIntakes)
          return problem("Diese Einträge können nicht gemeinsam geändert werden.", 400);
      }
      if (entries[0].kind === "stool") {
        const { id, at, data, revision } = entries[0];
        const result = await (body.action === "delete" ? db.prepare(deleteStool).bind(id, person, revision)
          : db.prepare(saveStool).bind(id, person, at, JSON.stringify(data), revision, body.action)).first();
        return result ? reply({ ok: true }) : conflict();
      }
      if (isActivityKind(first.kind)) {
        const { id, kind, at, title, data, revision } = first;
        const result = await (body.action === "delete" ? db.prepare(deleteActivity).bind(id, person, kind, revision)
          : db.prepare(saveActivity).bind(id, person, kind, at, title, JSON.stringify(data), revision, body.action)).first();
        return result ? reply({ ok: true }) : conflict();
      }
      const inputs = entries.map(entry => ({ ...entry, uniqueKey: diaryUniqueKey(entry) }));
      const result = await db.prepare(body.action === "delete" ? deleteEntries : writeEntries)
        .bind(JSON.stringify(inputs), person, body.action).all();
      return result.results.length === entries.length ? reply({ ok: true }) : conflict();
    } catch (error) {
      if (error instanceof Error && /unique constraint|SQLITE_CONSTRAINT_UNIQUE/i.test(error.message))
        return problem("Für diese Person besteht bereits ein entsprechender Eintrag. Bitte den bestehenden Eintrag aktualisieren.", 409);
      return unavailable();
    }
  }
  return { GET, POST };
}
