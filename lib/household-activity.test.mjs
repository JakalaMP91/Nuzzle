import test from "node:test";
import assert from "node:assert/strict";
import { householdKeys } from "./household-data.ts";
import { activityInsert, householdActivity, readHouseholdActivity } from "./household-activity.ts";
import { sqliteTestDb } from "./sqlite-test-db.mjs";

const empty = () => Object.fromEntries(householdKeys.map((key) => [key, []]));
const item = (id, name) => ({ id, name, icon: "basket" });
const time = Date.parse("2026-07-14T22:15:00Z");

test("Verlauf nutzt Berliner Kalendertage und unterscheidet Einkauf, Entfernen und Rückgängig", () => {
  const before = empty();
  before.items = [item(1, "Milch"), item(2, "Brot"), item(3, "Käse")];
  before.purchaseHistory = [{ id: "c", item: item(4, "Äpfel") }];
  const after = empty();
  after.items = [item(4, "Äpfel"), item(5, "Tee"), item(6, "Petersilie")];
  after.purchaseHistory = [{ id: "a", item: before.items[0] }, { id: "b", item: before.items[1] }];
  const entries = householdActivity(before, after, time);
  assert.ok(entries.every(({ day }) => day === "2026-07-15"));
  assert.deepEqual(entries.map(({ kind, count, names }) => [kind, count, names]), [
    ["shopping-bought", 2, ["Milch", "Brot"]],
    ["shopping-returned", 1, ["Äpfel"]],
    ["shopping-added", 2, ["Tee", "Petersilie"]],
    ["shopping-removed", 1, ["Käse"]],
  ]);
});

test("Aufgabenwiederholungen, Rezeptbewertungen und Kategorien werden separat gezählt", () => {
  const before = empty(), after = empty();
  before.tasks = [{ id: 1, title: "Pflanzen gießen", recurrence: { completed: 3 } }];
  before.recipes = [{ id: "a", title: "Eintopf", categories: ["Winter"], rating: 4, cooked: 2 }];
  after.tasks = [{ id: 1, title: "Pflanzen gießen", recurrence: { completed: 5 } }];
  after.recipes = [{ ...before.recipes[0], categories: [], rating: 0, prepared: 3 }];
  assert.deepEqual(householdActivity(before, after, time).map(({ kind, count }) => [kind, count]), [
    ["recipe-made", 1], ["recipe-rating-reset", 1], ["category-removed", 1], ["task-completed", 2],
  ]);
});

test("Leseseiten enthalten ganze Tage, und eine falsche Revision erzeugt keinen Eintrag", async () => {
  const { db, sql } = sqliteTestDb(["0000_marvelous_firebrand.sql", "0014_household_activity.sql"]);
  sql.exec("INSERT INTO household (id, revision, data, updated_at) VALUES (1, 10, '{}', 0)");
  const stale = activityInsert(db, "household", 9, [{ day: "2026-07-15", kind: "shopping-added", count: 1, names: ["Milch"] }]);
  assert.equal((await stale.run()).changes, 0);
  const insert = sql.prepare("INSERT INTO household_activity VALUES ('household', ?, ?, 'shopping-added', 1, '[\"Milch\"]')");
  for (let day = 1; day <= 8; day++) insert.run(day, `2026-07-0${day}`);
  insert.run(9, "2026-07-02");
  const first = await readHouseholdActivity(db, "9999-12-31");
  assert.equal(first.entries.length, 7);
  assert.deepEqual(first.entries.at(-1), { day: "2026-07-02", kind: "shopping-added", count: 2, names: ["Milch"] });
  assert.equal(first.next, "2026-07-02");
  const older = await readHouseholdActivity(db, first.next);
  assert.deepEqual(older.entries.map(({ day }) => day), ["2026-07-01"]);
  assert.equal(older.next, null);
  sql.close();
});
