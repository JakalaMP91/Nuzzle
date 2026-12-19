import test from "node:test";
import assert from "node:assert/strict";
import { analysisPayload } from "./diary-assist.ts";
import { entryText } from "./diary-display.ts";
import { exportRecord } from "./diary-export.ts";
import { parseDiaryEntry } from "./diary-model.ts";
import { mealPortionFactor, portionFractions, portionIngredientQuantity, portionNutrition, scaleMealAmount } from "./diary-portion.ts";

const meal = {
  id: "food", person: "PersonB", at: "2026-03-28T12:00", kind: "meal", title: "Reis", revision: 1,
  data: {
    ingredients: [{ name: "Reis", amount: "300", unit: "g", estimated: true, status: "confirmed" }, { name: "Salz", status: "confirmed" }],
    nutrition: { energyKcal: { min: 500, max: 700 }, proteinG: 39 },
    note: "Persönliche Notiz",
  },
};

test("Portionswechsel skaliert immer dieselben Ausgangsmengen und Schätzwerte", () => {
  const factors = [0.25, 1 / 3, 0.5, 2 / 3, 0.75];
  for (const [index, portionFraction] of portionFractions.entries()) {
    const data = { ...meal.data, portionFraction };
    assert.ok(parseDiaryEntry({ ...meal, data }));
    const factor = mealPortionFactor(data);
    assert.equal(factor, factors[index]);
    assert.equal(portionIngredientQuantity(data.ingredients[0], factor).amount, String(300 * factor));
    assert.equal(portionIngredientQuantity(data.ingredients[1], factor).amount, undefined);
    assert.equal(portionNutrition(data.nutrition.energyKcal, factor, true), 600 * factor);
    assert.equal(scaleMealAmount("150", 1 / factor), String(150 / factor));
  }
  assert.equal(meal.data.ingredients[0].amount, "300");
  assert.equal(parseDiaryEntry({ ...meal, data: { portionFraction: "1/8" } }), null);
});

test("Portionsnotiz und verzehrte Menge erscheinen im Verlauf, Export und in der Analyse", () => {
  const portioned = { ...meal, data: { ...meal.data, portionFraction: "2/3" } };
  assert.equal(entryText(portioned), "2/3 Portion");
  const { fields } = exportRecord(portioned, { notes: true, nutrition: true });
  assert.equal(fields.Portion, "2/3 Portion");
  assert.equal(fields["Zutat 1 Menge"], "200");
  assert.equal(fields["Zutat 1 Einheit"], "g");
  assert.equal(fields["Energie geschätzt (kcal)"], "400");
  assert.equal(fields["Eiweiß geschätzt (g)"], "26");
  assert.equal(fields["Persönliche Notiz"], meal.data.note);
  assert.deepEqual(analysisPayload([portioned], false)[0].fields, {
    portion: "2/3 Portion", ingredients: [{ name: "Reis", amount: "200", unit: "g", estimated: true }, { name: "Salz", amount: "" }],
  });
});

test("Alte Freitextportionen behalten Notiz und bisherige Mengen", () => {
  const legacy = { ...meal, data: { ...meal.data, portion: "½ Portion" } };
  assert.ok(parseDiaryEntry(legacy));
  assert.equal(entryText(legacy), "½ Portion");
  assert.equal(exportRecord(legacy, { notes: false, nutrition: true }).fields["Zutat 1 Menge"], "300");
  assert.equal(exportRecord(legacy, { notes: false, nutrition: true }).fields["Energie geschätzt (kcal)"], "600");
});

test("Eigene Multiplikatoren skalieren Zutaten, Schätzwerte und Portionsnotiz", () => {
  const scaled = { ...meal, data: { ...meal.data, portionMultiplier: 1.5 } };
  assert.ok(parseDiaryEntry(scaled));
  assert.equal(mealPortionFactor(scaled.data), 1.5);
  assert.equal(entryText(scaled), "1,5 × Portion");
  assert.equal(portionIngredientQuantity(meal.data.ingredients[0], 1.5).amount, "450");
  assert.equal(scaleMealAmount("450", 1 / 1.5), "300");
  assert.equal(exportRecord(scaled, { notes: false, nutrition: true }).fields["Energie geschätzt (kcal)"], "900");
  assert.equal(analysisPayload([scaled], false)[0].fields.ingredients[0].amount, "450");
  for (const portionMultiplier of [0, -1, Infinity, "1,5"]) {
    assert.equal(parseDiaryEntry({ ...meal, data: { portionMultiplier } }), null);
  }
  assert.equal(parseDiaryEntry({ ...meal, data: { portionMultiplier: 1.5, portionFraction: "1/2" } }), null);
});
