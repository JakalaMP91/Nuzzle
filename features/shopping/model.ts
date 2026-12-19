import type { ProductIcon } from "@/lib/product-icon";
import type { ShoppingUnit } from "@/lib/recipe-quantity";
import type { CommentAuthor } from "@/lib/household-identity";

export type ShoppingItem = {
  id: number;
  name: string;
  amount?: number;
  count?: number;
  weight?: number;
  unit?: ShoppingUnit;
  productType?: string;
  detail?: string;
  note?: string;
  icon: ProductIcon;
  iconOverride?: ProductIcon;
  source?: string;
  frequentTemplateId?: number;
  frequentKey?: string;
  addedAt?: number;
  lastPurchasedAt?: number;
  createdBy?: CommentAuthor;
  iconPreference?: boolean;
};

export type ShoppingSort = "custom" | "alphabetical" | "chronological";
export function sortShopping(items: ShoppingItem[], mode: ShoppingSort) {
  if (mode === "alphabetical") return [...items].sort((a, b) => a.name.localeCompare(b.name, "de"));
  if (mode === "chronological") {
    const timestamp = (item: ShoppingItem) =>
      item.addedAt ?? (item.id >= 946684800000 && item.id < 4102444800000 ? item.id : 0);
    return [...items].sort((a, b) => timestamp(a) - timestamp(b));
  }
  return items;
}
export type PurchaseRecord = { id: string; item: ShoppingItem; checkedAt: number; actor?: CommentAuthor };

export const initialItems: ShoppingItem[] = [
  { id: 1, name: "Vollmilch", amount: 2, unit: "l", productType: "3,5 %", icon: "milk", source: "Kartoffelgratin" },
  { id: 2, name: "Äpfel", amount: 5, unit: "Stk", productType: "Braeburn", icon: "apple" },
  {
    id: 3,
    name: "Karotten",
    amount: 500,
    unit: "g",
    note: "am liebsten lose",
    icon: "carrot",
    source: "Linseneintopf",
  },
  { id: 4, name: "Spülmittel", amount: 1, unit: "Stk", productType: "sensitiv", icon: "cleaner" },
];
export const seedRecent: ShoppingItem[] = [
  { id: 101, name: "Haferflocken", detail: "500 g · zart", icon: "bread" },
  { id: 102, name: "Kaffeebohnen", detail: "1 kg · Espresso", icon: "coffee" },
];

export const initialPantry: ShoppingItem[] = [
  { id: 301, name: "Zucchini", detail: "2 Stück", icon: "carrot" },
  { id: 302, name: "Kaffeebohnen", detail: "1 kg", icon: "coffee" },
  { id: 303, name: "Milch", detail: "1 l", icon: "milk" },
];
export const seedPurchaseHistory: PurchaseRecord[] = [
  {
    id: "sample-rice",
    item: { id: 401, name: "Basmatireis", amount: 1, unit: "kg", icon: "bread" },
    checkedAt: Date.now() - 124 * 86400000,
  },
  {
    id: "sample-tomatoes",
    item: { id: 402, name: "Passierte Tomaten", amount: 2, unit: "Stk", icon: "carrot" },
    checkedAt: Date.now() - 91 * 86400000,
  },
  {
    id: "sample-oats",
    item: { id: 403, name: "Haferdrink", amount: 1, unit: "l", icon: "milk" },
    checkedAt: Date.now() - 72 * 86400000,
  },
  {
    id: "sample-pasta",
    item: { id: 404, name: "Pasta", amount: 500, unit: "g", icon: "bread" },
    checkedAt: Date.now() - 155 * 86400000,
  },
  {
    id: "sample-coffee",
    item: { id: 405, name: "Filterkaffee", amount: 1, unit: "kg", icon: "coffee" },
    checkedAt: Date.now() - 68 * 86400000,
  },
  {
    id: "sample-apples",
    item: { id: 406, name: "Apfelmus", amount: 1, unit: "Stk", icon: "apple" },
    checkedAt: Date.now() - 102 * 86400000,
  },
];

export const productKey = (name: string) => name.trim().toLocaleLowerCase("de-DE");

export function suggestionScore(name: string, seed: number) {
  let hash = seed;
  for (const char of name) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) / 4294967295;
}

export function itemDetail(item: ShoppingItem) {
  if (item.detail) return item.detail;
  const parts: string[] = [];
  if (item.amount) parts.push(`${item.amount.toLocaleString("de-DE")} ${item.unit ?? "Stk"}`);
  else if (item.weight) parts.push(`${item.weight.toLocaleString("de-DE")} ${item.unit ?? "g"}`);
  else if (item.count) parts.push(`${item.count.toLocaleString("de-DE")} Stk`);
  if (item.productType) parts.push(item.productType);
  return parts.join(" · ");
}
