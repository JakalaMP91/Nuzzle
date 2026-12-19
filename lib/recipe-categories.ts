export const recipeFilters = ["Alle", "Lieblingsrezepte"] as const;

const categoryKey = (name: string) => name.trim().replace(/\s+/g, " ").normalize("NFC").toLocaleLowerCase("de");

export function cleanRecipeCategory(name: string) {
  const clean = name.trim().replace(/\s+/g, " ").normalize("NFC");
  return clean.length <= 60 && !recipeFilters.some((filter) => categoryKey(filter) === categoryKey(clean)) ? clean : "";
}

export function findRecipeCategory(name: string, categories: readonly string[]) {
  const key = categoryKey(name);
  return categories.find((category) => categoryKey(category) === key);
}

export function removeRecipeCategory(categories: string[], name: string) {
  const key = categoryKey(name);
  const remaining = categories.filter((category) => categoryKey(category) !== key);
  return remaining.length === categories.length ? categories : remaining;
}

const relatedCategories = [
  ["Süß", "Süßspeise", "Süßspeisen", "Dessert", "Desserts", "Nachtisch", "Nachspeise", "Nachspeisen"],
  ["Kuchen", "Cake", "Kuchen und Torten"],
  ["Vegetarisch", "Vegetarian"],
  ["Vegan", "Pflanzlich"],
  ["Frühstück", "Breakfast"],
  ["Ofengericht", "Ofengerichte", "Aus dem Ofen"],
  ["Brot", "Bread"],
].map((group) => group.map(categoryKey));

export function matchImportedCategories(proposed: readonly string[], existing: readonly string[]) {
  const candidates = proposed.map(cleanRecipeCategory).filter(Boolean);
  const matches = candidates.flatMap((name) => {
    const exact = findRecipeCategory(name, existing);
    if (exact) return [exact];
    const group = relatedCategories.find((names) => names.includes(categoryKey(name)));
    const related = group && existing.find((category) => group.includes(categoryKey(category)));
    return related ? [related] : [];
  });
  return matches.length ? [...new Set(matches)] : candidates.slice(0, 1);
}
