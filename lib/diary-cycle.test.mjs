import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createDiaryCycleService } from "./diary-cycle-service.ts";
import { createDiaryService } from "./diary-service.ts";
import { cycleCalendar, cycleCsv, cycleDay, cycleDayLabels, cycleDayNumber, cycleHistory, cycleReportRows, parseCycleEntry } from "./diary-cycle.ts";

const origin = "https://nuzzle.example";
const today = "2026-12-03";
const entry = {
  id: "cycle1", revision: 0, kind: "period", start: "2026-11-03",
  flow: "medium", symptoms: ["Krämpfe"], note: "Persönliche Testnotiz",
};

function setup(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0007_diary.sql", "0008_diary_partner_intakes.sql", "0009_diary_cycle.sql", "0010_diary_stool.sql", "0011_diary_cycle_days.sql", "0012_diary_partner_symptoms.sql", "0013_diary_activity_and_cycle_day.sql"]) {
    sqlite.exec(readFileSync(new URL("../drizzle/" + migration, import.meta.url), "utf8"));
  }
  function prepare(sql, args = []) {
    const numbered = Object.fromEntries(args.map((value, i) => [String(i + 1), value]));
    const execute = () => ({ results: sqlite.prepare(sql).all(numbered) });
    return {
      bind: (...values) => prepare(sql, values), execute,
      first: async () => sqlite.prepare(sql).get(numbered) ?? null,
    };
  }
  async function batch(queries) {
    sqlite.exec("BEGIN");
    try {
      const results = queries.map(query => query.execute());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  }
  const dependencies = { db: { prepare, batch }, identify: async request => request.headers.get("x-test-person") };
  const cycle = createDiaryCycleService({ ...dependencies, today: () => today });
  const diary = createDiaryService(dependencies);
  function request(person, body, requestOrigin = origin) {
    const headers = { origin: requestOrigin, "Content-Type": "application/json" };
    if (person) headers["x-test-person"] = person;
    return new Request(origin + "/api/diary-cycle", { headers, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
  }
  return {
    sqlite,
    get: person => cycle.GET(request(person)),
    send: (person, body, requestOrigin) => cycle.POST(request(person, { person, ...body }, requestOrigin)),
    diary: (person, body) => body ? diary.POST(request(person, body)) : diary.GET(request(person)),
  };
}
const enabled = (revision, value = true) => ({ action: "enabled", enabled: value, revision });
const save = (row = entry, settingsRevision = 1) => ({ action: "save", entry: row, settingsRevision });

test("Zyklus-Tracking ist pro Konto aus und erfordert Anmeldung sowie gleichen Ursprung", async t => {
  const api = setup(t);
  assert.equal((await api.get(null)).status, 401);
  const response = await api.get("PersonA");
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  assert.deepEqual(await response.json(), { person: "PersonA", enabled: false, revision: 0, hasEntries: false, entries: [] });
  assert.equal((await api.send("PersonA", save())).status, 409);
  assert.equal((await api.send("PersonA", enabled(0), "https://other.invalid")).status, 403);
  assert.equal((await api.send("PersonB", { ...enabled(0), person: "PersonA" })).status, 403);
  assert.equal((await api.send("PersonA", enabled(0))).status, 200);
  assert.equal((await api.send("PersonA", enabled(0))).status, 409);
  assert.equal((await (await api.get("PersonB")).json()).enabled, false);
});

test("Zykluseinträge bleiben trotz Tagebuchfreigaben beim eigenen Konto", async t => {
  const api = setup(t);
  assert.equal((await api.send("PersonA", enabled(0))).status, 200);
  assert.equal((await api.send("PersonA", save())).status, 200);
  assert.equal((await api.send("PersonB", enabled(0))).status, 200);
  assert.equal((await api.send("PersonB", save({ ...entry, revision: 1 }))).status, 409);
  assert.equal((await api.send("PersonB", { action: "delete", id: entry.id, revision: 1, settingsRevision: 1 })).status, 409);
  assert.equal((await api.send("PersonB", save({ ...entry, note: "Eigener Eintrag" }))).status, 200);
  assert.deepEqual((await (await api.get("PersonB")).json()).entries.map(row => row.note), ["Eigener Eintrag"]);
  assert.deepEqual((await (await api.get("PersonA")).json()).entries.map(row => row.note), [entry.note]);
  assert.equal((await api.diary("PersonA", { action: "sharing", shared: ["symptom", "meal"],
    allowPartnerMeals: true, allowPartnerMedications: true })).status, 200);
  assert.deepEqual((await (await api.diary("PersonA")).json()).entries, []);
  assert.deepEqual((await (await api.diary("PersonB")).json()).entries, []);
  assert.equal((await api.diary("PersonA", { action: "sharing", shared: ["period"], allowPartnerMeals: true, revision: 1 })).status, 400);
});

test("Pausieren erhält Daten, Sperren alter Entwürfe und Löschen greifen nur im eigenen Zyklus", async t => {
  const api = setup(t);
  await api.send("PersonA", enabled(0));
  await api.send("PersonA", save());
  await api.send("PersonB", enabled(0));
  await api.send("PersonB", save());
  const paused = await (await api.send("PersonA", enabled(1, false))).json();
  assert.deepEqual(paused, { person: "PersonA", enabled: false, revision: 2, hasEntries: true, entries: [] });
  assert.equal((await api.send("PersonA", save({ ...entry, revision: 1 }, 2))).status, 409);
  const resumed = await (await api.send("PersonA", enabled(2))).json();
  assert.equal(resumed.entries[0].note, entry.note);
  assert.equal((await api.send("PersonA", save({ ...entry, revision: 1 }))).status, 409);
  assert.equal((await api.send("PersonA", { action: "erase", revision: 2 })).status, 409);
  await api.send("PersonA", enabled(3, false));
  const erased = await (await api.send("PersonA", { action: "erase", revision: 4 })).json();
  assert.deepEqual(erased, { person: "PersonA", enabled: false, revision: 5, hasEntries: false, entries: [] });
  assert.equal(api.sqlite.prepare("SELECT COUNT(*) AS count FROM diary_cycle_entry WHERE person = 'PersonA'").get().count, 0);
  assert.equal((await (await api.get("PersonB")).json()).entries.length, 1);
});

test("Bearbeiten und Löschen prüfen Revisionen und doppelte Blutungstage", async t => {
  const api = setup(t);
  await api.send("PersonA", enabled(0));
  assert.equal((await api.send("PersonA", save())).status, 200);
  assert.equal((await api.send("PersonA", save({ ...entry, id: "overlap" }))).status, 409);
  const spot = { ...entry, id: "spotting", kind: "spotting", flow: null };
  const duplicate = await api.send("PersonA", save(spot));
  assert.equal(duplicate.status, 409);
  assert.match((await duplicate.json()).error, /bereits einen Zykluseintrag/);
  assert.throws(() => api.sqlite.prepare(
    "INSERT INTO diary_cycle_entry(person,id,kind,starts_on,symptoms,note,revision) VALUES ('PersonA','raw','spotting',?,'[]','',1)",
  ).run(entry.start), /UNIQUE/);
  assert.equal((await api.send("PersonA", save({ ...spot, start: "2026-11-07" }))).status, 200);
  assert.equal((await api.send("PersonA", save({ ...entry, revision: 1, start: "2026-11-07" }))).status, 409);
  const future = await api.send("PersonA", save({ ...entry, revision: 1, start: "2026-12-04" }));
  assert.equal(future.status, 400);
  assert.match((await future.json()).error, /Zukunft/);
  assert.equal((await api.send("PersonA", save({ ...entry, revision: 1, start: "2026-11-06" }))).status, 200);
  assert.equal((await api.send("PersonA", save({ ...entry, revision: 1, start: "2026-11-08" }))).status, 409);
  assert.equal((await api.send("PersonA", save({ ...entry, revision: 2, end: "2026-11-08" }))).status, 400);
  assert.equal((await api.send("PersonA", { action: "delete", id: entry.id, revision: 1, settingsRevision: 1 })).status, 409);
  assert.equal((await api.send("PersonA", { action: "delete", id: entry.id, revision: 2, settingsRevision: 1 })).status, 200);
  assert.deepEqual((await (await api.get("PersonA")).json()).entries.map(row => row.kind), ["spotting"]);
});

test("Zyklustage zählen über Monatsgrenzen und beginnen nur bei einer erfassten Menstruation neu", () => {
  const rows = [
    { ...entry, start: "2026-10-30" },
    { ...entry, start: "2026-10-31" },
    { ...entry, start: "2026-11-20", kind: "spotting", flow: null },
    { ...entry, start: "2026-11-27" },
    { ...entry, start: "2026-11-28" },
  ];
  const { startsNewestFirst } = cycleCalendar(rows, today);
  const number = day => cycleDayNumber(day, today, startsNewestFirst);
  assert.equal(number("2026-10-29"), undefined);
  assert.equal(number("2026-10-30"), 1);
  assert.equal(number("2026-11-01"), 3);
  assert.equal(number("2026-11-20"), 22);
  assert.equal(number("2026-11-26"), 28);
  assert.equal(number("2026-11-27"), 1);
  assert.equal(number(today), 7);
  assert.equal(number("2026-12-04"), undefined);
});

test("Jeder gespeicherte Kalendertag erhält eine Zeile im Export", () => {
  const current = { ...entry, id: "cycle2", start: "2026-12-03", note: "=TEST()" };
  assert.equal(cycleDay("2026-02-29"), false);
  assert.equal(cycleDay("2028-02-29"), true);
  assert.equal(parseCycleEntry({ ...entry, end: "2026-12-04" }, today), null);
  assert.equal(parseCycleEntry({ ...entry, kind: "spotting" }, today), null);
  assert.equal(parseCycleEntry({ ...entry, start: "2026-12-04" }, today), null);
  assert.deepEqual(cycleHistory([entry, current]).map(cycle => [cycle.bleedingDays, cycle.cycleDays]), [[1, null], [1, 30]]);
  const report = cycleReportRows([entry, current], "2026-11-03", today, false);
  assert.equal(report.rows.length, 2);
  assert.deepEqual(report.headers, ["Datum", "Eintrag", "Stärke", "Beschwerden"]);
  assert.doesNotMatch(cycleCsv(report), /Testnotiz|TEST/);
  assert.match(cycleCsv(cycleReportRows([entry, current], "2026-12-01", today, true)), /"'=TEST\(\)"/);
});

test("Der erste Blutungstag und einzelne Lücken bleiben über Monatsgrenzen erkennbar", () => {
  const periods = ["2026-10-31", "2026-11-02", "2026-11-03", "2026-11-06"].map(start => ({ ...entry, id: start, start }));
  const { days, forecast } = cycleCalendar(periods, today);
  assert.equal(forecast, false);
  assert.equal(days.get("2026-10-31").begins, true);
  assert.deepEqual(days.get("2026-11-01"), { missing: true });
  assert.equal(days.get("2026-11-02").begins, undefined);
  assert.equal(days.get("2026-11-04"), undefined);
  assert.equal(days.get("2026-11-06").begins, true);
  assert.deepEqual(cycleReportRows(periods, "2026-11-01", "2026-11-01", false).rows, []);
  const spotting = { ...entry, id: "spot", kind: "spotting", start: "2026-11-01", flow: null };
  const withSpotting = cycleCalendar([...periods, spotting], today).days;
  assert.equal(withSpotting.get(spotting.start).missing, undefined);
  assert.equal(withSpotting.get("2026-11-02").begins, true);
});

test("Prognosen verwenden mindestens drei vergleichbare abgeschlossene Zyklen", () => {
  const periods = ["2026-08-31", "2026-09-27", "2026-10-25", "2026-11-22"].map(start => ({ ...entry, id: start, start }));
  const { days, forecast } = cycleCalendar(periods, today);
  assert.equal(forecast, true);
  assert.equal(days.get("2026-11-30"), undefined);
  assert.equal(days.get("2026-12-03").fertile, true);
  assert.deepEqual(cycleDayLabels(days.get("2026-12-06")), ["Geschätzter Eisprung", "Geschätzte erhöhte Fruchtbarkeit"]);
  assert.deepEqual(days.get("2026-12-19"), { expected: true });
  assert.deepEqual(days.get("2026-12-20"), { expected: true });
  assert.equal(cycleCalendar(periods.slice(1), today).forecast, false);
  assert.equal(cycleCalendar([...periods.slice(0, 3), { ...entry, start: "2026-12-02" }], today).forecast, false);
  assert.equal(cycleCalendar(periods, "2026-12-21").forecast, false);
});

test("Migration wandelt alte Zeiträume in Einzeltage um und erhält die ursprünglichen Notizen", t => {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  const sql = (name) => readFileSync(new URL("../drizzle/" + name, import.meta.url), "utf8");
  sqlite.exec(sql("0009_diary_cycle.sql"));
  const insert = sqlite.prepare("INSERT INTO diary_cycle_entry(person,id,kind,starts_on,ends_on,flow,symptoms,note,revision) VALUES (?,?,?,?,?,?,?,?,?)");
  insert.run("PersonA", "old", "period", "2026-10-31", "2026-11-02", "medium", '["Krämpfe"]', "Testnotiz", 2);
  insert.run("PersonA", "spot", "spotting", "2026-11-02", null, null, "[]", "", 1);
  insert.run("PersonB", "own", "period", "2026-11-01", null, "light", "[]", "", 1);
  sqlite.exec(sql("0011_diary_cycle_days.sql"));
  const rows = sqlite.prepare("SELECT person,id,kind,starts_on,ends_on,flow,symptoms,note,revision FROM diary_cycle_entry ORDER BY person,starts_on,kind").all();
  assert.equal(rows.length, 5);
  assert.ok(rows.every(row => row.ends_on === null));
  assert.deepEqual(rows.slice(0, 3).map(row => [row.starts_on,row.flow,row.note,row.symptoms]),
    [["2026-10-31","medium","Testnotiz",'["Krämpfe"]'],["2026-11-01","medium","","[]"],["2026-11-02","medium","","[]"]]);
  assert.equal(rows[0].id, "old");
  assert.equal(rows[0].revision, 3);
  assert.equal(rows[4].id, "own");
  assert.throws(() => insert.run("PersonA", "range", "period", "2026-11-10", "2026-11-12", null, "[]", "", 1), /single days/);
  assert.throws(() => insert.run("PersonA", "repeat", "period", "2026-11-02", null, null, "[]", "", 1), /UNIQUE/);
});
