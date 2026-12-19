import assert from "node:assert/strict";
import test from "node:test";
import { applyMealTemplate, matchingMealFavorite, mealTemplate } from "./diary-meal-favorites.ts";
import { exportRecord } from "./diary-export.ts";

test("Eine Mahlzeitenkopie übernimmt die Vorlage und lässt die Identität des Entwurfs stehen", () => {
  const source = {
    title:" Reis ", id:"source", person:"PersonA", revision:5, at:"2026-11-30T12:00",
    data:{ingredients:[{name:"Reis", amount:"300", unit:"g", status:"confirmed"}], portionFraction:"1/2",
      nutrition:{energyKcal:600}, groupId:"alte-gruppe", note:"alte Notiz", deviation:"alt", mealId:"alt"},
  };
  const draft = { id:"draft", person:"PersonB", kind:"meal", revision:0, at:"2026-12-03T08:30", title:"", data:{portionMultiplier:0.8} };
  assert.deepEqual(applyMealTemplate(draft, source), {
    ...draft, title:"Reis", data:{ingredients:source.data.ingredients, nutrition:source.data.nutrition, portionFraction:"1/2"},
  });
  assert.equal(source.data.groupId,"alte-gruppe");
  const favorite = { id:"fav1", ...mealTemplate(source) };
  assert.equal(matchingMealFavorite([favorite], { ...source, data:{...source.data,nutrition:{energyKcal:610}} }), favorite);
  assert.equal(matchingMealFavorite([favorite], { ...source, data:{...source.data,portionFraction:"1/3"} }), undefined);
});

test("Der separate Bristol-Eintrag erhält Typ und Konsistenz im Export", () => {
  const entry = { id:"stool", person:"PersonB", kind:"stool", title:"Stuhlgang", revision:1, at:"2026-12-03T08:30", data:{bristol:4} };
  const fields = exportRecord(entry,{notes:false,nutrition:false}).fields;
  assert.equal(fields.Kategorie,"Stuhlgang");
  assert.equal(fields["Bristol-Typ"],"4");
  assert.equal(fields.Konsistenz,"Glatt, weich und geformt");
  assert.equal(fields["Uhrzeit (Berlin)"],"08:30");
});
