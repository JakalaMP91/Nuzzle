import test from "node:test";
import assert from "node:assert/strict";
import { mergeCoffee } from "./coffee-merge.ts";

const coffee = (id, name) => ({ id, name, profiles: [] });
const collection = (...coffees) => ({ coffees, profileNames: [] });

test("Kaffee-Abgleich kombiniert unabhängige Änderungen und Profilvorschläge", () => {
  const base = collection(coffee("a", "Alt"), coffee("b", "Älter"));
  const local = collection(coffee("a", "Lokal"), coffee("b", "Älter"));
  const cloud = collection(coffee("a", "Alt"), coffee("b", "Cloud"));
  local.profileNames = ["Filter"];
  cloud.profileNames = ["Espresso"];
  const result = mergeCoffee(base, local, cloud);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.data.coffees.map(item => item.name), ["Lokal", "Cloud"]);
  assert.deepEqual(result.data.profileNames, ["Espresso", "Filter"]);
});

test("alte Entwürfe ohne Ausgangsstand machen fehlende Kaffees sichtbar", () => {
  const local = collection(coffee("a", "Lokal"));
  const cloud = collection(coffee("b", "Cloud"));
  const { conflicts } = mergeCoffee(null, local, cloud);
  assert.equal(conflicts.length, 2);
  const choices = new Map(conflicts.map(({ key, local }) => [key, local ? "local" : "cloud"]));
  const result = mergeCoffee(null, local, cloud, choices);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.data.coffees.map(item => item.name), ["Cloud", "Lokal"]);
});
