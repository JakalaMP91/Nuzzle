import test from "node:test";
import assert from "node:assert/strict";
import { matchImportedCategories, removeRecipeCategory } from "./recipe-categories.ts";

test("Import verwendet exakte vorhandene Namen und bündelt gleichbedeutende Vorschläge", () => {
  assert.deepEqual(matchImportedCategories([" vegetarisch ", "Dessert", "Süß", "Schnell"], ["Vegetarisch", "Süß"]), ["Vegetarisch", "Süß"]);
  assert.deepEqual(matchImportedCategories(["Dessert"], ["Süß", "Dessert"]), ["Dessert"]);
  assert.deepEqual(matchImportedCategories(["Alle", "Wärmend", "Herbst"], ["Frühstück"]), ["Wärmend"]);
});

test("Löschen entfernt Schreibvarianten derselben Kategorie", () => {
  assert.deepEqual(removeRecipeCategory(["Süß", " süß ", "Herbst"], "Süß"), ["Herbst"]);
});
