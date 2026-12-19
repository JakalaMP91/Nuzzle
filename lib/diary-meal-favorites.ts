import type { Entry } from "./diary-model.ts";

export const mealTemplateFields = ["ingredients", "nutrition", "portion", "portionFraction", "portionMultiplier", "recipeId", "source", "sourceUrl"] as const;
export type MealTemplate = Pick<Entry, "title" | "data">;
export type MealFavorite = MealTemplate & { id: string };

export function mealTemplate(entry: MealTemplate): MealTemplate {
  const data = Object.fromEntries(mealTemplateFields.flatMap(key =>
    entry.data[key] == null ? [] : [[key, entry.data[key]]]));
  return { title: entry.title.trim(), data };
}

export function applyMealTemplate(entry: Entry, template: MealTemplate): Entry {
  const data = { ...entry.data };
  for (const key of mealTemplateFields) delete data[key];
  const meal = mealTemplate(template);
  return { ...entry, title: meal.title, data: { ...data, ...meal.data } };
}

export function mealFavorites(profile?: Entry): MealFavorite[] {
  return Array.isArray(profile?.data.mealFavorites) ? profile.data.mealFavorites : [];
}

export function matchingMealFavorite(favorites: MealFavorite[], entry: MealTemplate) {
  const key = ({ title, data }: MealTemplate) => JSON.stringify([
    title.trim(), data.ingredients ?? [], data.portion ?? "", data.portionFraction ?? "", data.portionMultiplier ?? 1,
  ]);
  const sample = key(entry);
  return favorites.find(favorite => key(favorite) === sample);
}
