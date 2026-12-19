import { parsePositiveAmount, parseRecipeQuantity, shoppingUnits, type ShoppingUnit } from "./recipe-quantity.ts";

export type Ingredient = {
  name: string;
  status: string;
  amount?: string;
  unit?: ShoppingUnit;
  detail?: string;
  estimated?: boolean;
};

const aliases: Record<string, ShoppingUnit> = {
  st: "Stk", stück: "Stk", stueck: "Stk", gramm: "g", kilogramm: "kg", milliliter: "ml",
  liter: "l", esslöffel: "EL", teelöffel: "TL", packungen: "Packung", dosen: "Dose",
};
const quantityStart = /^(?:(ca\.?|etwa|ungefähr)\s+)?(\d+\s+\d+\s*\/\s*\d+|\d*\s*[½¼¾]|\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?)(?:\s*(?:[-–—]|bis)\s*(\d+(?:[.,]\d+)?))?/iu;
const decimal = (n: number) => n.toLocaleString("de-DE", { useGrouping: false, maximumFractionDigits: 3 });
const knownUnit = (raw: string) => {
  const key = raw.toLocaleLowerCase("de-DE").replace(/\.$/, "");
  return shoppingUnits.find(value => value.toLocaleLowerCase("de-DE") === key) ?? (Object.hasOwn(aliases, key) ? aliases[key] : undefined);
};

export function diaryIngredientQuantity(input: { amount?: string | number; unit?: string; detail?: string; estimated?: boolean }) {
  let raw = String(input.amount ?? "").trim();
  const repeatedUnit = raw.match(/^(\d+(?:[.,]\d+)?)\s*([\p{L}]+)\.?\s*(?:[-–—]|bis)\s*(\d+(?:[.,]\d+)?)\s*([\p{L}]+)\.?(.*)$/iu);
  if (repeatedUnit && knownUnit(repeatedUnit[2]) && knownUnit(repeatedUnit[2]) === knownUnit(repeatedUnit[4])) {
    raw = repeatedUnit[1] + "-" + repeatedUnit[3] + " " + knownUnit(repeatedUnit[2]) + repeatedUnit[5];
  }
  const match = raw.match(quantityStart);
  const first = match && (parsePositiveAmount(match[2]) ?? parseRecipeQuantity(match[2]).amount ?? (/^0(?:[.,]0+)?$/.test(match[2]) ? 0 : undefined));
  const numericEnd = match?.[3] ? Number(match[3].replace(",", ".")) : NaN;
  const last = Number.isFinite(numericEnd) ? numericEnd : undefined;
  const estimate = first != null && last !== undefined ? (first + last) / 2 : first;
  const remainder = match && estimate ? raw.slice(match[0].length).trim() : raw;
  const givenUnit = input.unit?.trim() ?? "";
  const suffix = remainder.match(/^[\p{L}]+\.?(?=$|\s|[·,;()])/u)?.[0] ?? "";
  const unit = estimate ? knownUnit(givenUnit) ?? knownUnit(suffix) : undefined;
  const rest = estimate && knownUnit(suffix) ? remainder.slice(suffix.length).replace(/^[\s·,;]+/, "") : remainder;
  const detail = [...new Set([givenUnit && !knownUnit(givenUnit) ? givenUnit : "", rest, input.detail?.trim()].filter(Boolean))].join(" · ");
  return {
    ...(estimate ? { amount: decimal(estimate) } : {}),
    ...(unit ? { unit } : {}),
    ...(detail ? { detail } : {}),
    ...(estimate && (input.estimated || match?.[1] || last !== undefined) ? { estimated: true } : {}),
  };
}

export function diaryIngredientText(ingredient: Ingredient, quantity = diaryIngredientQuantity(ingredient)) {
  const { amount, unit, detail, estimated } = quantity;
  return [[amount && estimated ? "ca." : "", amount, unit].filter(Boolean).join(" "), detail].filter(Boolean).join(" · ");
}

export function ingredientsForNutrition(ingredients: Ingredient[]) {
  return ingredients.flatMap(item => {
    const name = item.name.trim();
    return name && item.status !== "rejected" ? [{ name, ...diaryIngredientQuantity(item) }] : [];
  });
}

export function nutritionEstimate(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (!value || typeof value !== "object" || !("min" in value) || !("max" in value)) return undefined;
  if (typeof value.min !== "number" || typeof value.max !== "number" || value.min < 0 || value.max < value.min || !Number.isFinite(value.max)) return undefined;
  return Math.round((value.min / 2 + value.max / 2) * 10) / 10;
}
