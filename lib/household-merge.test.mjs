import test from "node:test";
import assert from "node:assert/strict";
import { mergeHousehold } from "./household-merge.ts";

const data = () => ({ items: [], recent: [], recipeRecent: [], pantry: [], purchaseHistory: [], recipes: [], customCategories: [], taskLanes: [{ id: "open", title: "Offen", color: "red" }], tasks: [{ id: 1, title: "Erste", status: "open", assignee: "PersonB" }, { id: 2, title: "Zweite", status: "open", assignee: "PersonA" }] });
const copy = (value) => structuredClone(value);

test("verschiedene Aufgaben und Felder werden zusammengeführt", () => {
  const base = data(), local = copy(base), remote = copy(base);
  local.tasks[0].title = "Lokal";
  remote.tasks[1].title = "Gemeinsam";
  remote.tasks[0].assignee = "PersonA";
  const result = mergeHousehold(base, local, remote);
  assert.equal(result.tasks[0].title, "Lokal");
  assert.equal(result.tasks[0].assignee, "PersonA");
  assert.equal(result.tasks[1].title, "Gemeinsam");
});
test("das gleiche unterschiedlich geänderte Feld bleibt ein Konflikt", () => {
  const base = data(), local = copy(base), remote = copy(base);
  local.tasks[0].title = "Eins"; remote.tasks[0].title = "Zwei";
  assert.equal(mergeHousehold(base, local, remote), null);
});
test("Löschen gegen Bearbeiten und konkurrierende Sortierung bleiben Konflikte", () => {
  const base = data(), local = copy(base), remote = copy(base);
  local.tasks.shift(); remote.tasks[0].title = "Bearbeitet";
  assert.equal(mergeHousehold(base, local, remote), null);
  const l = copy(base), r = copy(base);
  l.tasks.reverse(); r.tasks.push({ id: 3, title: "Neu", status: "open", assignee: "PersonB" });
  assert.equal(mergeHousehold(base, l, r), null);
});
test("Bereichsänderungen und gleichzeitige Aufgabenänderungen bleiben Konflikte", () => {
  const base = data(), local = copy(base), remote = copy(base);
  local.taskLanes = []; remote.tasks[0].title = "Bearbeitet";
  assert.equal(mergeHousehold(base, local, remote), null);
});
test("Einkauf und Aufgaben sowie unabhängige Ergänzungen werden zusammengeführt", () => {
  const base = data(), local = copy(base), remote = copy(base);
  local.items = [{ id: 1, name: "Milch", icon: "milk" }]; remote.tasks[0].title = "Aktualisiert";
  assert.deepEqual(mergeHousehold(base, local, remote).items, local.items);
  remote.recent = [{ id: 2, name: "Brot", icon: "bread" }];
  assert.deepEqual(mergeHousehold(base, local, remote).recent, remote.recent);
});
test("gleiche Änderungen und einseitige Aufgabe-Erstellung sind wiederholbar", () => {
  const base = data(), local = copy(base), remote = copy(base);
  local.tasks.push({ id: 3, title: "Neu", status: "open", assignee: "PersonB" });
  remote.tasks[0].assignee = "Gemeinsam";
  const merged = mergeHousehold(base, local, remote);
  assert.equal(merged.tasks.length, 3);
  assert.equal(merged.tasks[0].assignee, "Gemeinsam");
  assert.deepEqual(mergeHousehold(base, merged, remote), merged);
});


test("zwei Geräte fügen Artikel und Vorschläge ohne Verlust zusammen", () => {
  const base=data(), local=copy(base), remote=copy(base);
  base.items=[{id:10,name:"Alt",icon:"milk"}]; local.items=copy(base.items); remote.items=copy(base.items);
  local.items.push({id:11,name:"Lokal",icon:"milk"}); remote.items.push({id:12,name:"Fremd",icon:"bread"});
  local.recent.unshift({id:13,name:"Lokal",icon:"milk"}); remote.recent.unshift({id:14,name:"Fremd",icon:"bread"});
  const merged=mergeHousehold(base,local,remote);
  assert.deepEqual(merged.items.map(x=>x.id),[10,11,12]); assert.deepEqual(merged.recent.map(x=>x.id),[13,14]);
  assert.deepEqual(mergeHousehold(base,merged,remote),merged);
});
test("Einkauf und unabhängige Rezeptbearbeitung können zusammengeführt werden", () => {
  const base=data(),local=copy(base),remote=copy(base);
  local.items.push({id:11,name:"Milch",icon:"milk"}); remote.recipes.push({id:"r1",title:"Essen"});
  const merged=mergeHousehold(base,local,remote); assert.deepEqual(merged.items,local.items); assert.deepEqual(merged.recipes,remote.recipes);
});
test("unabhängige Bearbeitungen und Löschungen werden mit Ergänzungen zusammengeführt", () => {
  const base=data(); base.items=[{id:1,name:"Milch",icon:"milk"},{id:2,name:"Brot",icon:"bread"}];
  const local=copy(base),remote=copy(base);
  local.items.pop();
  remote.items[0].name="Vollmilch";
  remote.items.push({id:3,name:"Käse",icon:"milk"});
  assert.deepEqual(mergeHousehold(base,local,remote).items,remote.items.filter(item=>item.id!==2));
});
test("widersprüchliche Änderungen am selben Einkaufsposten, Reihenfolgen und ID-Kollisionen bleiben geschützt", () => {
  const base=data(); base.items=[{id:1,name:"Milch",icon:"milk"},{id:2,name:"Brot",icon:"bread"}];
  const local=copy(base),remote=copy(base); local.items.pop(); remote.items[1].name="Vollkornbrot";
  let area; assert.equal(mergeHousehold(base,local,remote,x=>area=x),null); assert.equal(area,"shopping");
  const a=copy(base),b=copy(base); a.items[0].name="Lokal"; b.items[0].name="Gemeinsam"; assert.equal(mergeHousehold(base,a,b),null);
  const c=copy(base),d=copy(base); c.items.reverse(); d.items.push({id:5,name:"Neu",icon:"milk"}); assert.equal(mergeHousehold(base,c,d),null);
  const e=copy(base),f=copy(base); e.items.push({id:7,name:"Eins",icon:"milk"}); f.items.push({id:7,name:"Zwei",icon:"milk"}); assert.equal(mergeHousehold(base,e,f),null);
});

test("ein Einkauf mit Verlauf und eine unabhängige Ergänzung sind auch nach Wiederholung konsistent", () => {
  const base = data();
  const milk = { id: 1, name: "Milch", icon: "milk" };
  const bread = { id: 2, name: "Brot", icon: "bread" };
  base.items = [milk];
  const local = copy(base), remote = copy(base);
  local.items = [];
  local.recent = [{ ...milk, id: 3, lastPurchasedAt: 30 }];
  local.purchaseHistory = [{ id: "purchase", item: milk, checkedAt: 30 }];
  remote.items.push(bread);
  const result = mergeHousehold(base, local, remote);
  assert.deepEqual(result, { ...local, items: [bread] });
  assert.deepEqual(mergeHousehold(base, result, remote), result);
});

test("beidseitiges Abhaken desselben Postens erzeugt keinen doppelten Kauf", () => {
  const base = data();
  const item = { id: 1, name: "Milch", icon: "milk" };
  base.items = [item];
  const local = copy(base), remote = copy(base);
  local.items = [];
  remote.items = [];
  local.purchaseHistory = [{ id: "local", item, checkedAt: 30 }];
  remote.purchaseHistory = [{ id: "remote", item, checkedAt: 40 }];
  assert.equal(mergeHousehold(base, local, remote), null);
});

test("konkurrierende Symbolpräferenzen für dasselbe Produkt bleiben Konflikte", () => {
  const base = data(), local = copy(base), remote = copy(base);
  local.recent = [{ id: 1, name: "milch", icon: "milk", iconPreference: true }];
  remote.recent = [{ id: 2, name: "Milch", icon: "water", iconPreference: true }];
  assert.equal(mergeHousehold(base, local, remote), null);
});

test("Einfügungen um einen gemeinsamen neuen Posten behalten beide Reihenfolgen", () => {
  const base = data(), local = copy(base), remote = copy(base);
  const milk = { id: 1, name: "Milch", icon: "milk" };
  const bread = { id: 2, name: "Brot", icon: "bread" };
  const apple = { id: 3, name: "Apfel", icon: "apple" };
  local.items = [milk, bread];
  remote.items = [apple, milk];
  assert.deepEqual(mergeHousehold(base, local, remote).items, [apple, milk, bread]);
});
test("verschiedene Positionen und entgegengesetzte Reihenfolge gemeinsamer neuer Einträge bleiben Konflikt", () => {
  const base=data(); base.items=[{id:1,name:"Alt",icon:"milk"}];
  const l=copy(base),r=copy(base); const x={id:2,name:"Neu",icon:"milk"}; l.items.unshift(x);r.items.push(x);assert.equal(mergeHousehold(base,l,r),null);
  const a=copy(base),b=copy(base),y={id:3,name:"Andere",icon:"milk"};a.items.push(x,y);b.items.push(y,x);assert.equal(mergeHousehold(base,a,b),null);
});

test("verschiedene Rezepte und neu angelegte Kategorien werden ohne Konflikt zusammengeführt", () => {
  const base = data();
  base.recipes = [{ id: "1", title: "Alt" }, { id: "2", title: "Auch alt" }];
  const local = copy(base), cloud = copy(base);
  local.recipes[0].title = "Lokal";
  cloud.recipes[1].title = "Gemeinsam";
  local.customCategories.push("Suppe");
  cloud.customCategories.push("Kuchen");
  const result = mergeHousehold(base, local, cloud);
  assert.deepEqual(result.recipes.map(recipe => recipe.title), ["Lokal", "Gemeinsam"]);
  assert.deepEqual(new Set(result.customCategories), new Set(["Suppe", "Kuchen"]));
});

test("Entscheidungen für einzelne Rezepte, Aufgaben und Einkäufe erhalten unabhängige Änderungen", () => {
  const base = data();
  base.recipes = [{ id: "1", title: "Brot" }, { id: "2", title: "Suppe" }];
  base.items = [{ id: 1, name: "Apfel", icon: "apple" }];
  const local = copy(base), cloud = copy(base);
  local.recipes[0].title = "Roggenbrot";
  cloud.recipes.shift();
  cloud.recipes[0].title = "Kürbissuppe";
  local.items[0].name = "Birne";
  cloud.items[0].name = "Banane";
  local.tasks[0].title = "Lokal";
  cloud.tasks[0].title = "Gemeinsam";
  cloud.tasks[0].assignee = "PersonA";
  local.tasks[1].title = "Lokal für Aufgabe zwei";
  let conflicts;
  assert.equal(mergeHousehold(base, local, cloud, undefined, { onConflict: value => { conflicts = value; } }), null);
  assert.equal(conflicts.length, 3);
  assert.equal(conflicts.find(entry => entry.label === "Roggenbrot").cloud, undefined);
  const choices = new Map(conflicts.map(({ key, label }) => [key, label === "Birne" ? "cloud" : "local"]));
  const merged = mergeHousehold(base, local, cloud, undefined, { choices });
  assert.deepEqual(merged.recipes.map(recipe => recipe.title).sort(), ["Kürbissuppe", "Roggenbrot"]);
  assert.equal(merged.items[0].name, "Banane");
  assert.equal(merged.tasks[0].title, "Lokal");
  assert.equal(merged.tasks[0].assignee, "PersonA");
  assert.equal(merged.tasks[1].title, "Lokal für Aufgabe zwei");
});

test("manuelle Auswahl bei doppeltem Kauf betrifft nur die kollidierenden Verlaufseinträge", () => {
  const base = data(), local = copy(base), cloud = copy(base);
  const milk = { id: 1, name: "Milch", icon: "milk" };
  const apple = { id: 2, name: "Apfel", icon: "apple" };
  local.purchaseHistory = [{ id: "l", item: milk, checkedAt: 1 }, { id: "other", item: apple, checkedAt: 1 }];
  cloud.purchaseHistory = [{ id: "r", item: milk, checkedAt: 2 }];
  let conflicts;
  assert.equal(mergeHousehold(base, local, cloud, undefined, { onConflict: value => { conflicts = value; } }), null);
  assert.equal(conflicts.length, 1);
  const choices = new Map([[conflicts[0].key, "cloud"]]);
  assert.deepEqual(mergeHousehold(base, local, cloud, undefined, { choices }).purchaseHistory.map(item => item.id), ["r", "other"]);
});
