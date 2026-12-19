import { CakeSlice, CookingPot, Croissant } from "lucide-react";
import { getProductIcon, type ProductIcon } from "@/lib/product-icon";
import { parseRecipeQuantity } from "@/lib/recipe-quantity";
import type { CommentAuthor } from "@/lib/household-identity";
import type { ShoppingItem } from "@/features/shopping/model";

type RecipeIcon = "bread" | "pot" | "cake";
type RecipeSource = "images" | "pdf" | "text" | "manual";

export type Ingredient = {
  id: string;
  name: string;
  detail: string;
  icon: ProductIcon;
  optional?: boolean;
  pantry?: boolean;
};
export type RecipeStep = {
  id: string;
  text: string;
  ingredientIds: string[];
  ingredientAmounts?: Record<string, string>;
  output?: string;
  inputStepIds?: string[];
};
type RecipeVariantGroup = {
  id: string;
  title: string;
  replaces: string[];
  options: { id: string; label: string; ingredients: Ingredient[] }[];
};
export type RecipeVersion = { id: string; title: string; ingredients: Ingredient[]; steps: RecipeStep[] };
export type Recipe = {
  id: string;
  title: string;
  description: string;
  categories: string[];
  icon: RecipeIcon;
  image?: string;
  sourceUrl?: string;
  sourceType?: RecipeSource;
  minutes: number | null;
  servings: number | null;
  rating: number;
  favorite: boolean;
  createdBy?: CommentAuthor;
  createdAt?: number;
  tryLater: boolean;
  prepared?: number;
  cooked?: number;
  baked?: number;
  lastPrepared?: string;
  ingredients: Ingredient[];
  steps?: RecipeStep[];
  versions?: RecipeVersion[];
  variantGroups?: RecipeVariantGroup[];
};

export type RecipeDraft = {
  id?: string;
  title: string;
  description: string;
  categories: string[];
  minutes: number | null;
  servings: number | null;
  prepared: number;
  ingredients: Ingredient[];
  steps: RecipeStep[];
  versions: RecipeVersion[];
  image?: string;
  sourceUrl?: string;
  sourceType?: RecipeSource;
};

export const recipeIcons = { bread: Croissant, pot: CookingPot, cake: CakeSlice };

export function normalizeStepLinks(steps: RecipeStep[]): RecipeStep[] {
  const available = new Set<string>();
  return steps.map((step) => {
    const next = {
      ...step,
      ingredientAmounts: step.ingredientAmounts
        ? Object.fromEntries(Object.entries(step.ingredientAmounts).filter(([id]) => step.ingredientIds.includes(id)))
        : undefined,
      inputStepIds: (step.inputStepIds ?? []).filter((id) => available.has(id)),
    };
    if (step.output?.trim()) available.add(step.id);
    return next;
  });
}

export const initialRecipes: Recipe[] = [
  {
    id: "brioche",
    title: "Sonntags-Brioche",
    description: "Weich, buttrig und genau richtig für ein langes Frühstück.",
    categories: ["Brot", "Frühstück"],
    icon: "bread",
    image: "/recipe-brioche.png",
    minutes: 210,
    servings: 8,
    rating: 4,
    favorite: true,
    tryLater: false,
    prepared: 3,
    lastPrepared: "14.09.2026",
    ingredients: [
      { id: "flour", name: "Weizenmehl", detail: "500 g · Type 550", icon: "bread" },
      { id: "yeast", name: "Hefe", detail: "1 Päckchen · trocken", icon: "bread" },
      { id: "milk", name: "Milch", detail: "100 ml", icon: "milk", pantry: true },
      { id: "eggs", name: "Eier", detail: "3 Stück", icon: "bread" },
      { id: "almonds", name: "Mandelblättchen", detail: "2 EL", icon: "bread", optional: true },
    ],
    steps: [
      {
        id: "b1",
        text: "Mehl und Hefe mischen. Milch und Eier zugeben und alles zu einem geschmeidigen Teig kneten.",
        ingredientIds: ["flour", "yeast", "milk", "eggs"],
      },
      {
        id: "b2",
        text: "Den Teig abgedeckt gehen lassen, bis er sein Volumen deutlich vergrößert hat.",
        ingredientIds: [],
      },
      {
        id: "b3",
        text: "Teig formen, nach Wunsch mit Mandelblättchen bestreuen und goldbraun backen.",
        ingredientIds: ["almonds"],
      },
    ],
    variantGroups: [
      {
        id: "dairy",
        title: "Milchprodukt",
        replaces: ["milk"],
        options: [
          {
            id: "milk",
            label: "100 ml Milch",
            ingredients: [{ id: "milk", name: "Milch", detail: "100 ml", icon: "milk", pantry: true }],
          },
          {
            id: "cream-milk",
            label: "50 ml Sahne + 50 ml Milch",
            ingredients: [
              { id: "cream-half", name: "Sahne", detail: "50 ml", icon: "milk" },
              { id: "milk-half", name: "Milch", detail: "50 ml", icon: "milk", pantry: true },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "lentil",
    title: "Roter Linseneintopf",
    description: "Wärmend, würzig und in einer halben Stunde fertig.",
    categories: ["Herzhaft", "Vegetarisch"],
    icon: "pot",
    minutes: 30,
    servings: 4,
    rating: 5,
    favorite: true,
    tryLater: false,
    prepared: 8,
    lastPrepared: "20.09.2026",
    ingredients: [
      { id: "lentils", name: "Rote Linsen", detail: "250 g", icon: "bread" },
      { id: "carrots", name: "Karotten", detail: "3 Stück", icon: "carrot" },
      { id: "tomatoes", name: "Tomaten", detail: "1 Dose · gehackt", icon: "carrot" },
      { id: "cumin", name: "Kreuzkümmel", detail: "1 TL", icon: "bread", pantry: true },
    ],
    steps: [
      {
        id: "l1",
        text: "Karotten klein schneiden und mit Kreuzkümmel kurz anbraten.",
        ingredientIds: ["carrots", "cumin"],
      },
      {
        id: "l2",
        text: "Linsen und Tomaten zugeben. Mit Wasser aufgießen und köcheln lassen, bis die Linsen weich sind.",
        ingredientIds: ["lentils", "tomatoes"],
      },
    ],
  },
  {
    id: "gratin",
    title: "Kartoffelgratin",
    description: "Knusprig überbacken und innen herrlich cremig.",
    categories: ["Herzhaft", "Ofengericht"],
    icon: "pot",
    minutes: 70,
    servings: 4,
    rating: 4,
    favorite: false,
    tryLater: false,
    prepared: 5,
    lastPrepared: "02.09.2026",
    ingredients: [
      { id: "potatoes", name: "Kartoffeln", detail: "1 kg · festkochend", icon: "carrot" },
      { id: "cream", name: "Sahne", detail: "250 ml", icon: "milk" },
      { id: "cheese", name: "Bergkäse", detail: "150 g", icon: "milk" },
    ],
  },
  {
    id: "lemon",
    title: "Zitronenkuchen",
    description: "Saftig, frisch und unkompliziert aus der Kastenform.",
    categories: ["Kuchen", "Süß"],
    icon: "cake",
    minutes: 65,
    servings: 12,
    rating: 0,
    favorite: false,
    tryLater: true,
    prepared: 0,
    ingredients: [
      { id: "lemons", name: "Bio-Zitronen", detail: "2 Stück", icon: "apple" },
      { id: "flour", name: "Weizenmehl", detail: "250 g", icon: "bread" },
      { id: "butter", name: "Butter", detail: "200 g", icon: "milk" },
    ],
  },
];

export const emptyRecipeDraft: RecipeDraft = {
  title: "",
  description: "",
  categories: [],
  minutes: null,
  servings: null,
  prepared: 0,
  ingredients: [],
  steps: [],
  versions: [],
};

export function legacyVersions(recipe: Recipe): RecipeVersion[] {
  if (recipe.versions) return recipe.versions;
  return (recipe.variantGroups ?? []).flatMap((group) =>
    group.options.slice(1).map((option) => {
      const ingredients = recipe.ingredients.filter((entry) => !group.replaces.includes(entry.id));
      const firstIndex = recipe.ingredients.findIndex((entry) => group.replaces.includes(entry.id));
      ingredients.splice(firstIndex < 0 ? ingredients.length : firstIndex, 0, ...option.ingredients);
      const steps = (recipe.steps ?? []).map((step) => ({
        ...step,
        ingredientIds: step.ingredientIds.some((id) => group.replaces.includes(id))
          ? [
              ...step.ingredientIds.filter((id) => !group.replaces.includes(id)),
              ...option.ingredients.map((entry) => entry.id),
            ]
          : [...step.ingredientIds],
      }));
      return { id: option.id, title: option.label || group.title, ingredients, steps };
    }),
  );
}

export function recipeItemFromIngredient(ingredient: Ingredient, recipeTitle: string): ShoppingItem {
  const quantity = parseRecipeQuantity(ingredient.detail);
  return {
    id: 0,
    name: ingredient.name,
    amount: quantity.amount,
    unit: quantity.unit,
    productType: quantity.amount ? quantity.remainder || undefined : undefined,
    note: quantity.amount ? undefined : quantity.remainder || undefined,
    icon: getProductIcon(ingredient.name),
    source: recipeTitle,
  };
}
