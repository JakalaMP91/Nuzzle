import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createDiaryService, diaryPersonForEmail } from "./diary-service.ts";
import { mealOccasion, medicationForMeal } from "./diary-medication.ts";
import { berlinNow, newEntry } from "./diary-display.ts";
import { exportRecord } from "./diary-export.ts";
import { isHeadacheTitle } from "./diary-symptom-details.ts";
import { hiddenDiaryKinds, optionalDiaryKinds } from "./diary-tracking.ts";

const origin = "https://nuzzle.example";
const today = "2026-12-09";
function setup(t) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../drizzle/0007_diary.sql", import.meta.url), "utf8"));
  sqlite.exec(readFileSync(new URL("../drizzle/0008_diary_partner_intakes.sql", import.meta.url), "utf8"));
  sqlite.exec(readFileSync(new URL("../drizzle/0010_diary_stool.sql", import.meta.url), "utf8"));
  sqlite.exec(readFileSync(new URL("../drizzle/0012_diary_partner_symptoms.sql", import.meta.url), "utf8"));
  sqlite.exec(readFileSync(new URL("../drizzle/0009_diary_cycle.sql", import.meta.url), "utf8"));
  sqlite.exec(readFileSync(new URL("../drizzle/0013_diary_activity_and_cycle_day.sql", import.meta.url), "utf8"));
  t.after(() => sqlite.close());
  function prepare(sql, args = []) {
    const numbered = Object.fromEntries(args.map((value, i) => [String(i + 1), value]));
    return {
      bind: (...values) => prepare(sql, values),
      all: async () => ({ results: sqlite.prepare(sql).all(numbered) }),
      first: async () => sqlite.prepare(sql).get(numbered) ?? null,
    };
  }
  const service = createDiaryService({ db: { prepare, batch: queries => Promise.all(queries.map(q => q.all())) },
    identify: async request => request.headers.get("x-test-person"), today: () => today });
  function request(person, body, requestOrigin = origin) {
    const headers = { origin: requestOrigin, "Content-Type": "application/json" };
    if (person) headers["x-test-person"] = person;
    return new Request(origin + "/api/diary", { headers, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
  }
  return {
    read: async person => (await service.GET(request(person))).json(),
    get: person => service.GET(request(person)),
    send: (person, body, requestOrigin) => service.POST(request(person, body, requestOrigin)),
    sqlite,
  };
}
const meal = (id, person) => ({ id, person, kind: "meal", title: "Testgericht", at: "2026-12-01T12:15",
  revision: 0, data: { groupId: "gemeinsam", portion: "klein", ingredients: [] } });
const symptom = { id: "s1", kind: "symptom", person: "PersonA", at: "2026-12-01T23:15",
  revision: 0, title: "Übelkeit", data: { severity: 3, ongoing: true } };
const save = (...entries) => ({ action: "save", entries });
const grant = (shared, allowPartnerMeals = false, revision = 0, allowPartnerMedications, allowPartnerSymptoms) =>
  ({ action: "sharing", shared, allowPartnerMeals, allowPartnerMedications, allowPartnerSymptoms, revision });

test("neue Tagebuchentwürfe erhalten sofort den aktuellen Berliner Zeitpunkt", () => {
  const before = berlinNow();
  const drafts = ["meal", "symptom", "medication", "stress", "sleep", "stool", "sport", "treatment"].map(kind => newEntry(kind, "PersonA"));
  const after = berlinNow();
  for (const draft of drafts) {
    assert.ok(draft.at >= before && draft.at <= after);
    assert.equal(draft.person, "PersonA");
    assert.equal(draft.data.dateOnly, undefined);
  }
});

test("Sport und Behandlung können bearbeitet und einzeln lesend freigegeben werden", async t => {
  const api = setup(t);
  const sport = { ...meal("sport", "PersonA"), kind: "sport", title: "Laufen", data: { durationMinutes: 45, intensity: 7, note: "Privat" } };
  const treatment = { ...meal("treatment", "PersonA"), kind: "treatment", title: "Physiotherapie", data: { durationMinutes: 20, effect: 0, improvedSymptom: "Nackenschmerz" } };
  assert.equal((await api.send("PersonA", save({ ...sport, data: { durationMinutes: 0, intensity: 7 } }))).status, 400);
  assert.equal((await api.send("PersonA", save({ ...treatment, data: { ...treatment.data, effect: 11 } }))).status, 400);
  assert.equal((await api.send("PersonB", save(sport))).status, 403);
  assert.equal((await api.send("PersonA", save(sport))).status, 200);
  assert.equal((await api.send("PersonA", save(treatment))).status, 200);
  assert.deepEqual((await api.read("PersonB")).entries, []);
  assert.equal((await api.send("PersonA", grant(["treatment"]))).status, 200);
  const [shared] = (await api.read("PersonB")).entries;
  assert.equal(shared.id, treatment.id);
  assert.equal(shared.editable, false);
  const fields = exportRecord(shared, {}).fields;
  assert.equal(fields["Besserung (0 bis 10)"], "0");
  assert.equal(fields["Gebessertes Symptom"], "Nackenschmerz");
  assert.equal((await api.send("PersonA", save({ ...treatment, revision: 1, data: { ...treatment.data, effect: 5 } }))).status, 200);
  assert.equal((await api.send("PersonA", { action: "delete", entries: [{ ...sport, revision: 1 }] })).status, 200);
  assert.equal(api.sqlite.prepare("SELECT data FROM diary_activity_entry WHERE id='sport'").get().data, "{}");
  assert.equal((await api.send("PersonA", { action: "restore", entries: [{ ...sport, revision: 2 }] })).status, 200);
  assert.deepEqual((await api.read("PersonA")).entries.find(row => row.id === sport.id).data, sport.data);
  assert.equal((await api.read("PersonA")).entries.find(row => row.id === treatment.id).data.effect, 5);
});

test("Sport- und Behandlungsvorlagen gehören nur zum eigenen Profil", async t => {
  const api = setup(t);
  const activityPresets = [{ id: "yoga", kind: "sport", title: "Yoga", intensity: 3 },
    { id: "physio", kind: "treatment", title: "Physiotherapie", durationMinutes: 30, improvedSymptom: "Nackenschmerz" }];
  const profile = { ...meal("profile", "PersonA"), kind: "profile", data: { activityPresets } };
  assert.equal((await api.send("PersonA", save({ ...profile, data: { activityPresets: [...activityPresets, activityPresets[0]] } }))).status, 400);
  assert.equal((await api.send("PersonA", save(profile))).status, 200);
  assert.deepEqual((await api.read("PersonA")).entries[0].data.activityPresets, activityPresets);
  assert.equal((await api.send("PersonA", grant(["sport", "treatment"]))).status, 200);
  assert.deepEqual((await api.read("PersonB")).entries, []);
});

test("Erfassungsfilter sind persönlich, behalten alte Einträge und sind rückgängig zu machen", async t => {
  const api = setup(t);
  const profile = { ...meal("profile", "PersonA"), kind: "profile", data: { favorites: ["Übelkeit"] } };
  const stress = { ...meal("stress", "PersonA"), kind: "stress", title: "Teststress", data: { level: 2 } };
  assert.equal((await api.send("PersonA", save(profile))).status, 200);
  assert.equal((await api.send("PersonA", save(stress))).status, 200);
  assert.equal((await api.send("PersonA", grant(["stress"]))).status, 200);
  const ownProfile = async () => (await api.read("PersonA")).entries.find(entry => entry.kind === "profile");
  assert.deepEqual(hiddenDiaryKinds((await ownProfile()).data.hiddenDiaryKinds), []);

  const withHidden = kinds => ({ ...profile, revision: 1, data: { ...profile.data, hiddenDiaryKinds: kinds } });
  assert.equal((await api.send("PersonA", save(withHidden(["meal"])))).status, 400);
  assert.equal((await api.send("PersonA", save(withHidden(["sleep", "sleep"])))).status, 400);
  assert.equal((await api.send("PersonB", save(withHidden(["stress"])))).status, 403);
  assert.equal((await api.send("PersonA", save(withHidden(optionalDiaryKinds)))).status, 200);
  assert.deepEqual((await ownProfile()).data, { ...profile.data, hiddenDiaryKinds: optionalDiaryKinds });
  assert.ok((await api.read("PersonA")).entries.some(entry => entry.id === stress.id));
  assert.deepEqual((await api.read("PersonB")).entries.map(({ id }) => id), [stress.id]);

  assert.equal((await api.send("PersonA", save({ ...withHidden([]), revision: 2 }))).status, 200);
  assert.deepEqual((await ownProfile()).data.hiddenDiaryKinds, []);
  assert.ok((await api.read("PersonA")).entries.some(entry => entry.id === stress.id));
});

test("Tagebuch blockiert zukünftige Daten in allen Erfassungsarten und erlaubt spätere Uhrzeiten am selben Tag", async t => {
  const api = setup(t);
  const fields = {
    meal: {}, symptom: { severity: 3 }, sleep: { hours: 7 }, stress: { level: 2 }, medication: {},
    stool: { bristol: 4 }, sport: { durationMinutes: 40, intensity: 8 }, treatment: { durationMinutes: 30 }, checkin: { status: "free" },
  };
  for (const [kind, data] of Object.entries(fields)) {
    const row = { ...meal(kind, "PersonA"), kind, data, at: "2026-12-10T00:00" };
    const response = await api.send("PersonA", save(row));
    assert.equal(response.status, 400, kind);
    assert.match((await response.json()).error, /Zukunft/, kind);
    assert.equal((await api.send("PersonA", save({ ...row, at: today + "T23:59" }))).status, 200, kind);
  }
  const futureEnd = await api.send("PersonA", save({ ...symptom, data: { severity: 3, end: "2026-12-10T00:00" } }));
  assert.equal(futureEnd.status, 400);
  assert.match((await futureEnd.json()).error, /Zukunft/);
});

test("speichert optionale Kopfschmerzangaben und Ausfälle und exportiert auch Nein-Antworten", async t => {
  const api = setup(t);
  for (const title of ["Kopfschmerz", "Starke Kopfschmerzen", "Kopfweh", "Migräne mit Aura", "Spannungs-Kopfschmerz"]) {
    assert.ok(isHeadacheTitle(title), title);
  }
  assert.equal(isHeadacheTitle("Übelkeit"), false);
  const headache = { answers: { bilateral: false, unilateral: true, aura: false }, medicationTaken: true,
    medications: [{ presetId: "test-med", name: "Testpräparat", dose: "0,5", unit: "ml", timesPerDay: 2, effect: "good" }] };
  const row = { ...symptom, id: "headache", title: "Kopfschmerzen", data: { severity: 3, headache, impact: { work: true, leisure: false } } };
  assert.equal((await api.send("PersonA", save(row))).status, 200);
  assert.deepEqual((await api.read("PersonB")).entries, []);
  const [stored] = (await api.read("PersonA")).entries;
  assert.deepEqual(stored.data, row.data);
  const { fields } = exportRecord(stored, {});
  assert.equal(fields["Bei der Arbeit ausgefallen?"], "Ja");
  assert.equal(fields["In der Freizeit ausgefallen?"], "Nein");
  assert.equal(fields["Beidseitig"], "Nein");
  assert.equal(fields["Einseitig"], "Ja");
  assert.equal(fields["Akutmedikament 1 Menge pro Einnahme"], "0,5");
  assert.equal(fields["Akutmedikament 1 Einnahmen pro Tag"], "2");
  assert.equal(fields["Akutmedikament 1 Wirkung"], "Gut");
  assert.equal((await api.send("PersonA", save({ ...row, id: "invalid-title", title: "Übelkeit" }))).status, 400);
  assert.equal((await api.send("PersonA", save({ ...row, id: "invalid-count", data: { ...row.data,
    headache: { ...headache, medications: [{ ...headache.medications[0], timesPerDay: 1.5 }] } } }))).status, 400);
  assert.equal((await api.send("PersonA", save({ ...symptom, data: { ...symptom.data, impact: { leisure: true } } }))).status, 200);
});

test("Bristol-Typ hat eigene Einträge und eine getrennte Lesefreigabe", async t => {
  const api = setup(t);
  const row = { ...symptom, id:"stool1", kind:"stool", title:"Stuhlgang", data:{bristol:4, note:"privat"} };
  assert.equal((await api.send("PersonA", save({ ...row, data:{bristol:8} }))).status, 400);
  assert.equal((await api.send("PersonB", save(row))).status, 403);
  assert.equal((await api.send("PersonA", save(row))).status, 200);
  assert.equal((await api.send("PersonA", save({ ...symptom, data:{...symptom.data,bristol:6} }))).status, 200);
  assert.equal((await api.send("PersonA", grant(["symptom"]))).status, 200);
  assert.deepEqual((await api.read("PersonB")).entries.map(item => item.kind), ["symptom"]);
  assert.equal((await api.send("PersonA", grant(["stool"], false, 1))).status, 200);
  const [shared] = (await api.read("PersonB")).entries;
  assert.equal(shared.kind, "stool");
  assert.equal(shared.data.bristol, 4);
  assert.equal(shared.editable, false);
  assert.equal((await api.send("PersonA", save({ ...row, revision:1, data:{bristol:5,note:"neu"} }))).status, 200);
  assert.equal((await api.send("PersonA", save({ ...row, revision:1 }))).status, 409);
  assert.equal((await api.send("PersonA", {action:"delete",entries:[{...row,revision:2}]})).status, 200);
  assert.equal((await api.read("PersonB")).entries.length, 0);
  assert.equal(api.sqlite.prepare("SELECT data FROM diary_stool_entry WHERE id = 'stool1'").get().data, "{}");
  assert.equal((await api.send("PersonA", {action:"restore",entries:[{...row,revision:3}]})).status, 200);
  assert.equal((await api.read("PersonA")).entries.find(item => item.id === "stool1").revision, 4);
  assert.equal((await api.read("PersonA")).entries.find(item => item.id === symptom.id).data.bristol, 6);
});

test("Mahlzeitenfavoriten bleiben im eigenen Profil und speichern nur Vorlagendaten", async t => {
  const api = setup(t);
  const favorite = { id:"fav1", title:"Reis", data:{ ingredients:[{name:"Reis",status:"confirmed", amount:"100", unit:"g"}], portionFraction:"1/2" } };
  const profile = { ...symptom, id:"profile1", kind:"profile", title:"Profil", data:{mealFavorites:[favorite]} };
  assert.equal((await api.send("PersonA", save({ ...profile, data:{mealFavorites:[{...favorite,data:{note:"privat"}}]} }))).status, 400);
  assert.equal((await api.send("PersonA", save(profile))).status, 200);
  assert.equal((await api.send("PersonA", grant(["meal"]))).status, 200);
  assert.deepEqual((await api.read("PersonB")).entries, []);
  assert.deepEqual((await api.read("PersonA")).entries[0].data.mealFavorites, [favorite]);
});

test("die additive Migration übernimmt gespeicherte Freigaben und ergänzt die neue Schreibvorgabe", t => {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL("../drizzle/0007_diary.sql", import.meta.url), "utf8"));
  sqlite.prepare("INSERT INTO diary_sharing(person,shared,allow_partner_meals,revision) VALUES (?,?,?,?)")
    .run("PersonA", '["symptom"]', 0, 3);
  sqlite.exec(readFileSync(new URL("../drizzle/0008_diary_partner_intakes.sql", import.meta.url), "utf8"));
  assert.deepEqual({ ...sqlite.prepare("SELECT * FROM diary_sharing").get() },
    { person:"PersonA", shared:'["symptom"]', allow_partner_meals:0, revision:3, allow_partner_medications:1 });
});

test("privat bei fehlender Freigabe; nur überprüfte, eindeutige Personenzuordnung", async t => {
  const api = setup(t);
  const mapping = '{"first@example.invalid":"PersonA","alias@example.invalid":"PersonA"}';
  assert.equal(diaryPersonForEmail("first@example.invalid", mapping), "PersonA");
  assert.equal(diaryPersonForEmail(" ALIAS@example.invalid ", mapping), "PersonA");
  assert.equal(diaryPersonForEmail("other@example.invalid", mapping), null);
  assert.equal(diaryPersonForEmail("first@example.invalid", '{"first@example.invalid":"PersonB"," FIRST@example.invalid ":"PersonA"}'), null);
  assert.equal(diaryPersonForEmail("first@example.invalid", '{"first@example.invalid":"PersonB"}'), "PersonB");
  assert.equal((await api.get(null)).status, 401);
  assert.equal((await api.send("PersonA", save(symptom), "https://other.invalid")).status, 403);
  assert.equal((await api.send("PersonA", save(symptom))).status, 200);
  assert.equal((await api.read("PersonB")).entries.length, 0);
  assert.equal((await api.send("PersonB", save(symptom))).status, 409);
  assert.equal((await api.send("PersonA", grant(["reminder", "profile"]))).status, 400);
  assert.equal((await api.send("PersonA", grant(["symptom"]))).status, 200);
  assert.equal((await api.read("PersonB")).entries[0].editable, false);
  assert.equal((await api.send("PersonA", grant([], false, 1))).status, 200);
  assert.deepEqual((await api.read("PersonB")).entries, []);
  assert.equal((await api.send("PersonA", grant(["symptom"], false, 1))).status, 409);
  assert.match((await api.get("PersonA")).headers.get("Cache-Control"), /no-store/);
});

test("Symptom-Schreibfreigabe startet für vorhandene Konten aus und erhält die bisherigen Rechte", t => {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0007_diary.sql", "0008_diary_partner_intakes.sql"]) {
    sqlite.exec(readFileSync(new URL("../drizzle/" + migration, import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO diary_sharing VALUES (?, ?, ?, ?, ?)").run("PersonA", '["symptom"]', 1, 4, 0);
  sqlite.exec(readFileSync(new URL("../drizzle/0012_diary_partner_symptoms.sql", import.meta.url), "utf8"));
  assert.deepEqual({ ...sqlite.prepare("SELECT * FROM diary_sharing").get() },
    { person: "PersonA", shared: '["symptom"]', allow_partner_meals: 1, revision: 4, allow_partner_medications: 0, allow_partner_symptoms: 0 });
});

test("Symptome für beide brauchen eine separate Schreibfreigabe und werden atomar und wiederholsicher gespeichert", async t => {
  const api = setup(t);
  const own = { ...symptom, id: "s-own", person: "PersonB" };
  const other = { ...symptom, id: "s-other" };
  assert.equal((await api.read("PersonB")).canWritePartnerSymptoms, false);
  assert.equal((await api.send("PersonA", grant([], true, 0, true, "ja"))).status, 400);
  assert.equal((await api.send("PersonB", save(own, other))).status, 409);
  assert.deepEqual((await api.read("PersonB")).entries, []);

  assert.equal((await api.send("PersonA", grant([], true, 0, true, true))).status, 200);
  assert.equal((await api.read("PersonB")).canWritePartnerSymptoms, true);
  assert.equal((await api.send("PersonB", save(own, other))).status, 200);
  assert.equal((await api.send("PersonB", save(own, other))).status, 200);
  assert.deepEqual((await api.read("PersonB")).entries.map(row => row.id), [own.id]);
  assert.equal((await api.read("PersonA")).entries[0].revision, 1);
  assert.equal((await api.send("PersonB", save({ ...other, revision: 1, data: { severity: 3 } }))).status, 409);
  assert.equal((await api.send("PersonB", save({ ...own, id: "neues-symptom", title: "Anderer Titel" }, other))).status, 400);

  assert.equal((await api.send("PersonA", grant(["symptom"], true, 1))).status, 200);
  assert.equal((await api.read("PersonB")).entries.find(row => row.id === other.id).editable, true);
  assert.equal((await api.send("PersonA", grant(["symptom"], true, 2, true, false))).status, 200);
  assert.equal((await api.read("PersonB")).entries.find(row => row.id === other.id).editable, false);
  assert.equal((await api.send("PersonB", save({ ...other, revision: 1 }))).status, 409);
});

test("eine Einnahme für beide verwendet die Medikamentenfreigabe und speichert zwei getrennte Einträge", async t => {
  const api = setup(t);
  const a = { ...meal("med-own", "PersonB"), kind: "medication", title: "Testpräparat", data: { dose: "1", unit: "Stk" } };
  const b = { ...a, id: "med-other", person: "PersonA" };
  assert.equal((await api.send("PersonA", grant([], true, 0, false))).status, 200);
  assert.equal((await api.send("PersonB", save(a, b))).status, 409);
  assert.deepEqual((await api.read("PersonB")).entries, []);
  assert.equal((await api.send("PersonA", grant([], true, 1, true))).status, 200);
  assert.equal((await api.send("PersonB", save(a, b))).status, 200);
  assert.equal((await api.send("PersonB", save(a, b))).status, 200);
  assert.deepEqual((await api.read("PersonB")).entries.map(row => [row.id, row.revision]), [[a.id, 1]]);
  assert.deepEqual((await api.read("PersonA")).entries.map(row => [row.id, row.revision]), [[b.id, 1]]);
});

test("beide Portionen atomar, Lesefreigaben unabhängig, eigene Korrektur bleibt erhalten", async t => {
  const api = setup(t);
  const a = meal("p1", "PersonB");
  const b = meal("p2", "PersonA");
  assert.equal((await api.read("PersonB")).canWritePartnerMeals, true);
  assert.equal((await api.send("PersonA", grant([]))).status, 200);
  assert.equal((await api.send("PersonB", save(a, b))).status, 409);
  assert.deepEqual((await api.read("PersonB")).entries, []);
  assert.equal((await api.send("PersonA", grant([], true, 1))).status, 200);
  assert.equal((await api.send("PersonB", save(a, b))).status, 200);
  assert.equal((await api.read("PersonB")).entries.length, 1);
  assert.equal((await api.send("PersonB", save({ ...b, revision: 1 }))).status, 409);
  const extra = { ...meal("undo-without-read", "PersonA"), data: {} };
  assert.equal((await api.send("PersonB", save(extra))).status, 200);
  assert.equal((await api.send("PersonB", {action:"delete",entries:[{...extra,revision:1}]})).status, 200);
  assert.equal((await api.send("PersonA", grant(["meal"], true, 2))).status, 200);
  const visible = (await api.read("PersonB")).entries;
  assert.equal(visible.length, 2);
  assert.ok(visible.every(e => e.editable));
  assert.equal((await api.send("PersonA", save({ ...b, revision: 1, data: { ...b.data, portion: "groß" } }))).status, 200);
  assert.equal((await api.send("PersonB", save({ ...a, revision: 1, title: "Veraltet" }, { ...b, revision: 1 }))).status, 409);
  const after = await api.read("PersonB");
  assert.equal(after.entries.find(e => e.id === "p1").revision, 1);
  assert.equal(after.entries.find(e => e.id === "p2").data.portion, "groß");
  const own = { ...meal("own", "PersonA"), data: {} };
  assert.equal((await api.send("PersonA", save(own))).status, 200);
  assert.equal((await api.send("PersonB", save({ ...own, revision: 1 }))).status, 409);
});

test("Löschen einer Portion, leere Tombstones und revisionssichere Rücknahme", async t => {
  const api = setup(t);
  const a = meal("a", "PersonB"), b = meal("b", "PersonA");
  await api.send("PersonA", grant(["meal"], true));
  await api.send("PersonB", save(a, b));
  const original = { ...a, revision: 1 };
  assert.equal((await api.send("PersonB", { action: "delete", entries: [original] })).status, 200);
  assert.deepEqual((await api.read("PersonB")).entries.map(e => e.id), ["b"]);
  assert.equal(api.sqlite.prepare("SELECT data FROM diary_entry WHERE id='a'").get().data, "{}");
  assert.equal((await api.send("PersonB", save(a))).status, 409);
  assert.equal((await api.send("PersonB", { action: "restore", entries: [original] })).status, 409);
  assert.equal((await api.send("PersonB", { action: "restore", entries: [{ ...a, revision: 2 }] })).status, 200);
  assert.equal((await api.read("PersonB")).entries.find(e => e.id === "a").revision, 3);
});

test("erneuter Versand der bereits gespeicherten Basis legt keine Kopie an und erhöht die Revision nicht", async t => {
  const api = setup(t);
  const base = meal("base", "PersonA");
  assert.equal((await api.send("PersonA", grant([], true))).status, 200);
  assert.equal((await api.send("PersonB", save(base))).status, 200);
  assert.equal((await api.send("PersonB", save(base))).status, 200);
  assert.equal((await api.send("PersonB", save({ ...base, title: "Andere Mahlzeit" }))).status, 409);
  assert.equal((await api.send("PersonA", save(base))).status, 409);
  assert.deepEqual((await api.read("PersonA")).entries.map(({ id, revision }) => ({ id, revision })), [{ id: "base", revision: 1 }]);
  assert.equal((await api.send("PersonA", grant([], false, 1))).status, 200);
  assert.equal((await api.send("PersonB", save(base))).status, 409);
});
test("eigene Vorlagen bleiben privat und ausgewählte Einnahmen werden atomar mit der Mahlzeit gespeichert", async t => {
  const api = setup(t);
  const preset = { id:"lunch",name:"Eintrag A",dose:"10",unit:"g",when:"lunch",relation:"before" };
  const manual = { id:"manual",name:"Eintrag B",dose:"1",unit:"Stk",when:"manual" };
  const profile = { ...meal("profile","PersonB"),kind:"profile",data:{medicationPresets:[preset,manual]} };
  assert.equal((await api.send("PersonB",save(profile))).status,200);
  assert.deepEqual((await api.read("PersonB")).entries[0].data.medicationPresets,[preset,manual]);
  assert.deepEqual((await api.read("PersonA")).entries,[]);
  assert.equal((await api.send("PersonB",save({...profile,revision:1,data:{medicationPresets:[preset,preset]}}))).status,400);
  const base = meal("meal-intake","PersonB");
  const intake = medicationForMeal(base,preset);
  assert.equal((await api.send("PersonB",save(base,{...intake,person:"PersonA"}))).status,400);
  assert.equal((await api.send("PersonB",save(base,{...intake,data:{...intake.data,mealId:"anderer-eintrag"}}))).status,400);
  assert.deepEqual((await api.read("PersonB")).entries.map(row=>row.kind),["profile"]);
  assert.equal((await api.send("PersonB",save(base,intake))).status,200);
  assert.equal((await api.send("PersonB",save(base,intake))).status,200);
  assert.deepEqual((await api.read("PersonB")).entries.filter(row=>row.kind!=="profile").map(({kind,revision})=>[kind,revision]),[["meal",1],["medication",1]]);
  assert.equal((await api.send("PersonB",{action:"delete",entries:[base,intake].map(row=>({...row,revision:1}))})).status,200);
  assert.deepEqual((await api.read("PersonB")).entries.map(row=>row.kind),["profile"]);
});

test("bestehende Mahlzeit lässt sich mit getrennten Einnahmen beider Personen ergänzen und sicher erneut senden", async t => {
  const api = setup(t);
  const base = { ...meal("own-original","PersonB"), data: { note:"privat" } };
  const profile = { ...meal("persona-profile","PersonA"),kind:"profile",data:{ favorites:["privat"],medicationPresets:[
    {id:"daily",name:"Vorlage B",dose:"1",unit:"Stk",when:"everyMeal",relation:"after",remindFrom:"2026-12-01T06:00"},
  ] } };
  assert.equal((await api.send("PersonA",save(profile))).status,200);
  let personb = await api.read("PersonB");
  assert.equal(personb.canWritePartnerMedications,true);
  assert.equal(personb.entries.length,0);
  assert.deepEqual(personb.partnerMedicationPresets,[{id:"daily",name:"Vorlage B",dose:"1",unit:"Stk",when:"everyMeal",relation:"after"}]);
  assert.equal((await api.send("PersonB",save(base))).status,200);
  const own = { ...base, revision:1, data:{...base.data,groupId:base.id} };
  const partner = { ...meal("own-copy","PersonA"), data:{groupId:base.id} };
  const m = medicationForMeal(own,{id:"daily",name:"Vorlage M",dose:"2",unit:"ml",when:"lunch",relation:"before"});
  const b = medicationForMeal(partner,personb.partnerMedicationPresets[0]);
  assert.equal((await api.send("PersonA",grant([],true,0,false))).status,200);
  assert.equal((await api.send("PersonB",save(own,partner,m,b))).status,409);
  assert.deepEqual((await api.read("PersonB")).partnerMedicationPresets,[]);
  assert.equal((await api.read("PersonB")).entries[0].revision,1);
  assert.equal((await api.send("PersonA",grant([],true,1,true))).status,200);
  assert.equal((await api.send("PersonB",save(own,partner,m,b))).status,200);
  assert.equal((await api.send("PersonB",save(own,partner,m,b))).status,200);
  personb = await api.read("PersonB");
  assert.equal(personb.entries.find(entry=>entry.id===base.id).pairedMeal,true);
  assert.equal(personb.entries.find(entry=>entry.id===base.id).revision,2);
  assert.deepEqual(personb.entries.filter(entry=>entry.kind==="medication").map(entry=>entry.id),[m.id]);
  const persona = await api.read("PersonA");
  assert.equal(persona.entries.find(entry=>entry.id===partner.id).data.note,undefined);
  assert.deepEqual(persona.entries.filter(entry=>entry.kind==="medication").map(entry=>entry.id),[b.id]);
  assert.equal((await api.send("PersonB",save({...partner,id:"weitere-kopie"}))).status,409);
});

test("Symptomfarben sind für sichtbare Symptome und das eigene Profil verfügbar", async t => {
  const api = setup(t);
  const colors = { "übelkeit":"#34754e", "kopfschmerz":"#3c65ae" };
  const profile = { ...meal("b-profile","PersonA"),kind:"profile",data:{symptomColors:colors,favorites:["Kopfschmerz"]} };
  assert.equal((await api.send("PersonA",save(profile,symptom))).status,400);
  assert.equal((await api.send("PersonA",save(profile))).status,200);
  assert.equal((await api.send("PersonA",save(symptom))).status,200);
  assert.deepEqual((await api.read("PersonB")).entries,[]);
  assert.equal((await api.send("PersonA",grant(["symptom"]))).status,200);
  const visible = (await api.read("PersonB")).entries;
  assert.deepEqual(visible.map(entry=>[entry.kind,entry.symptomColor]),[["symptom","#34754e"]]);
});
test("Mahlzeitenfenster schließen jeweils die untere Zeitgrenze ein", () => {
  const times = ["05:59","06:00","11:59","12:00","16:59","17:00","23:59","00:00"];
  assert.deepEqual(times.map(time=>mealOccasion("2026-12-01T"+time)),[undefined,"breakfast","breakfast","lunch","lunch","dinner","dinner",undefined]);
});

test("keine doppelten aktiven Symptome oder Tagesabschlüsse, Folgeereignis nach Ende zulässig", async t => {
  const api = setup(t);
  assert.equal((await api.send("PersonA", save(symptom))).status, 200);
  assert.equal((await api.send("PersonA", save({ ...symptom, id: "other", title: "  üBelKEIT  " }))).status, 409);
  assert.equal((await api.send("PersonA", save({ ...symptom, revision: 1, data: { severity: 3, end: "2026-12-02T00:20", ongoing: false } }))).status, 200);
  assert.equal((await api.send("PersonA", save({ ...symptom, id: "other", at: "2026-12-02T10:20" }))).status, 200);
  const checkin = { ...symptom, kind: "checkin", id: "c1", data: { status: "incomplete" } };
  assert.equal((await api.send("PersonA", save(checkin))).status, 200);
  assert.equal((await api.send("PersonA", save({ ...checkin, id: "c2" }))).status, 409);
  assert.equal((await api.send("PersonA", save({ ...symptom, at: "2026-02-31T12:00" }))).status, 400);
  assert.equal((await api.send("PersonA", save({ ...symptom, data: { severity: -1 } }))).status, 400);
});
