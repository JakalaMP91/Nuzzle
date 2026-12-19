import type { CoffeeBackup } from "./coffee-import.ts";
import type { HouseholdData } from "./household-data.ts";
import { madeCount } from "./recipe-library.ts";
import { sameSyncValue } from "./sync-merge.ts";

export type ActivityEntry = { day: string; kind: string; count: number; names: string[] };
type Entity = { id: string | number };
type Item = Entity & { name: string };
type Purchase = Entity & { item: Item };
type Recipe = Entity & { title: string; categories: string[]; prepared?: number; cooked?: number; baked?: number; rating?: number };
type Task = Entity & { title: string; done?: boolean; recurrence?: { completed?: number } };

const berlinDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" });
const nameLimit = 4;

function activityForDay(now: number) {
  const day = berlinDate.format(now);
  const groups = new Map<string, ActivityEntry>();
  const add = (kind: string, name: string, count = 1) => {
    const entry = groups.get(kind) ?? { day, kind, count: 0, names: [] };
    entry.count += count;
    const label = name.trim().slice(0, 100);
    if (label && entry.names.length < nameLimit && !entry.names.includes(label)) entry.names.push(label);
    groups.set(kind, entry);
  };
  return { add, results: () => [...groups.values()] };
}

function compare<T extends Entity>(before: T[], after: T[], changed: (next: T, previous?: T) => void, removed?: (previous: T) => void) {
  const previous = new Map(before.map((value) => [value.id, value]));
  const next = new Set(after.map((value) => value.id));
  for (const value of after) changed(value, previous.get(value.id));
  if (removed) for (const value of before) if (!next.has(value.id)) removed(value);
}

function fieldsChanged<T>(next: T, previous: T, fields: string[]) {
  const current = next as Record<string, unknown>, old = previous as Record<string, unknown>;
  return fields.some((field) => !sameSyncValue(current[field], old[field]));
}

function categoryNames(data: HouseholdData) {
  return new Set([...(data.customCategories as string[]), ...(data.recipes as Recipe[]).flatMap((recipe) => recipe.categories)]);
}

export function householdActivity(before: HouseholdData, after: HouseholdData, now: number) {
  const { add, results } = activityForDay(now);
  const bought = new Set<Entity["id"]>(), unbought = new Set<Entity["id"]>();
  compare(before.purchaseHistory as Purchase[], after.purchaseHistory as Purchase[], (record, previous) => {
    if (previous) return;
    bought.add(record.item.id);
    add("shopping-bought", record.item.name);
  }, (record) => unbought.add(record.item.id));
  compare(before.items as Item[], after.items as Item[], (item, previous) => {
    if (!previous) add(unbought.has(item.id) ? "shopping-returned" : "shopping-added", item.name);
    else if (fieldsChanged(item, previous, ["name", "amount", "unit", "productType", "note"])) add("shopping-edited", item.name);
  }, (item) => { if (!bought.has(item.id)) add("shopping-removed", item.name); });

  compare(before.recipes as Recipe[], after.recipes as Recipe[], (recipe, previous) => {
    if (!previous) { add("recipe-added", recipe.title); return; }
    if (fieldsChanged(recipe, previous, ["title", "description", "minutes", "servings", "ingredients", "steps", "versions", "image", "sourceUrl"])) add("recipe-edited", recipe.title);
    const made = madeCount(recipe) - madeCount(previous);
    if (made > 0) add("recipe-made", recipe.title, made);
    if ((recipe.rating ?? 0) !== (previous.rating ?? 0)) add(recipe.rating ? "recipe-rated" : "recipe-rating-reset", recipe.title);
  }, (recipe) => add("recipe-removed", recipe.title));
  const oldCategories = categoryNames(before), newCategories = categoryNames(after);
  for (const name of newCategories) if (!oldCategories.has(name)) add("category-added", name);
  for (const name of oldCategories) if (!newCategories.has(name)) add("category-removed", name);

  compare(before.tasks as Task[], after.tasks as Task[], (task, previous) => {
    if (!previous) { add("task-added", task.title); return; }
    const completed = (task.recurrence?.completed ?? 0) - (previous.recurrence?.completed ?? 0);
    if (completed > 0 || (task.done && !previous.done)) add("task-completed", task.title, Math.max(1, completed));
    else if ((previous.done && !task.done) || completed < 0) add("task-reopened", task.title);
    else if (fieldsChanged(task, previous, ["title", "description", "note", "status", "assignee", "dueDate", "dueTime", "priority"])) add("task-edited", task.title);
  }, (task) => add("task-removed", task.title));
  return results();
}

export function coffeeActivity(before: CoffeeBackup, after: CoffeeBackup, now: number) {
  const { add, results } = activityForDay(now);
  compare(before.coffees, after.coffees, (coffee, previous) => {
    if (!previous) add("coffee-added", coffee.name);
    else if (fieldsChanged(coffee, previous, ["name", "type", "available", "photo", "profiles"])) add("coffee-edited", coffee.name);
  }, (coffee) => add("coffee-removed", coffee.name));
  return results();
}

type ActivitySource = "household" | "coffee_collection";

export function activityInsert(db: Pick<D1Database, "prepare">, source: ActivitySource, revision: number, entries: ActivityEntry[]) {
  return db.prepare(`INSERT INTO household_activity (source, revision, day, kind, count, names)
    SELECT ?, ?, entry.value ->> '$.day', entry.value ->> '$.kind', entry.value ->> '$.count', entry.value -> '$.names'
    FROM json_each(?) AS entry
    WHERE ${revision === 0 ? "NOT " : ""}EXISTS (SELECT 1 FROM ${source} WHERE id = 1${revision === 0 ? "" : " AND revision = ?"})`)
    .bind(source, revision + 1, JSON.stringify(entries), ...(revision === 0 ? [] : [revision]));
}

export async function readHouseholdActivity(db: Pick<D1Database, "prepare">, before: string) {
  const days = await db.prepare("SELECT DISTINCT day FROM household_activity WHERE day < ? ORDER BY day DESC LIMIT 8").bind(before).all<{ day: string }>();
  const activeDays = days.results.slice(0, 7);
  if (!activeDays.length) return { entries: [], next: null };
  const lastDay = activeDays[activeDays.length - 1].day;
  const { results } = await db.prepare(`SELECT day, kind, count, names FROM household_activity
    WHERE day < ? AND day >= ? ORDER BY day DESC, kind DESC, revision DESC`)
    .bind(before, lastDay).all<{ day: string; kind: string; count: number; names: string }>();
  const groups = new Map<string, ActivityEntry>();
  for (const row of results) {
    const key = `${row.day}:${row.kind}`;
    const group = groups.get(key) ?? { day: row.day, kind: row.kind, count: 0, names: [] };
    group.count += row.count;
    group.names = [...new Set([...group.names, ...JSON.parse(row.names) as string[]])].slice(0, nameLimit);
    groups.set(key, group);
  }
  return { entries: [...groups.values()], next: days.results.length > activeDays.length ? lastDay : null };
}
