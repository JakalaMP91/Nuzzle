import { diaryIngredientQuantity, nutritionEstimate } from "./diary-ingredient.ts";
import { parsePositiveAmount } from "./recipe-quantity.ts";

const factors = { "1/4": 1 / 4, "1/3": 1 / 3, "1/2": 1 / 2, "2/3": 2 / 3, "3/4": 3 / 4 };
export type PortionFraction = keyof typeof factors;
export const portionFractions = Object.keys(factors) as PortionFraction[];

export function isPortionFraction(value: unknown): value is PortionFraction {
  return typeof value === "string" && Object.hasOwn(factors, value);
}

export function isPortionMultiplier(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function mealPortionFactor(data: Record<string, unknown>) {
  if (isPortionMultiplier(data.portionMultiplier)) return data.portionMultiplier;
  return isPortionFraction(data.portionFraction) ? factors[data.portionFraction] : 1;
}

export function mealPortionLabel(data: Record<string, unknown>) {
  if (isPortionMultiplier(data.portionMultiplier)) {
    return data.portionMultiplier.toLocaleString("de-DE", { maximumSignificantDigits: 16 }) + " × Portion";
  }
  return isPortionFraction(data.portionFraction) ? data.portionFraction + " Portion"
    : typeof data.portion === "string" ? data.portion : "";
}

export function scaleMealAmount(amount: string | undefined, factor: number) {
  if (!amount || factor === 1) return amount;
  const parsed = parsePositiveAmount(amount);
  if (parsed === null) return amount;
  const scaled = parsed * factor;
  if (!Number.isFinite(scaled)) return amount;
  return scaled.toLocaleString("de-DE", { useGrouping: false, ...(scaled < 0.001
    ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 3 }) });
}

export function portionIngredientQuantity(input: Parameters<typeof diaryIngredientQuantity>[0], factor: number) {
  const quantity = diaryIngredientQuantity(input);
  return { ...quantity, amount: scaleMealAmount(quantity.amount, factor) };
}

export function portionNutrition(value: unknown, factor: number, energy: boolean) {
  const estimate = nutritionEstimate(value);
  if (estimate === undefined || factor === 1) return estimate;
  const scaled = estimate * factor;
  if (!Number.isFinite(scaled)) return undefined;
  return energy ? Math.round(scaled) : Number(scaled.toFixed(1));
}
