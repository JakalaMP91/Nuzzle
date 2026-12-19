import { useState } from "react";
import type { RecipeSort } from "@/lib/recipe-library";
import { type Recipe, initialRecipes, legacyVersions } from "./model";

export function useRecipesState() {
  const [recipes, setRecipes] = useState<Recipe[]>(() =>
    initialRecipes.map((recipe) => ({ ...recipe, versions: legacyVersions(recipe) })),
  );
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [category, setCategory] = useState("Alle");
  const [recipeSort, setRecipeSort] = useState<RecipeSort>("chronological");
  const [introducedRecipeIds, setIntroducedRecipeIds] = useState<string[]>([]);
  const [viewedRecipeIds, setViewedRecipeIds] = useState<string[]>([]);
  const [editorSections, setEditorSections] = useState({ versions: false, ingredients: true, steps: true });
  const [selectedRecipeId, selectRecipe] = useState<string | null>(null);
  const [recipeImageOpen, setRecipeImageOpen] = useState(false);
  const [recipeServingsOverride, setRecipeServingsOverride] = useState<number | null>(null);
  function setSelectedRecipeId(next: string | null) {
    if (next !== selectedRecipeId) {
      setRecipeImageOpen(false);
      setRecipeServingsOverride(null);
    }
    selectRecipe(next);
  }
  const [importDialog, setImportDialog] = useState(false);
  const [shoppingDialog, setShoppingDialog] = useState(false);
  const [categoryDialog, setCategoryDialog] = useState(false);
  const [recipeEditor, setRecipeEditor] = useState(false);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [deleteRecipeDialog, setDeleteRecipeDialog] = useState(false);
  return {
    data: { recipes, setRecipes, customCategories, setCustomCategories },
    preferences: {
      category,
      setCategory,
      recipeSort,
      setRecipeSort,
      introducedRecipeIds,
      setIntroducedRecipeIds,
      viewedRecipeIds,
      setViewedRecipeIds,
      editorSections,
      setEditorSections,
    },
    navigation: {
      recipeServingsOverride,
      setRecipeServingsOverride,
      selectedRecipeId,
      setSelectedRecipeId,
      recipeImageOpen,
      setRecipeImageOpen,
      importDialog,
      setImportDialog,
      shoppingDialog,
      setShoppingDialog,
      categoryDialog,
      setCategoryDialog,
      recipeEditor,
      setRecipeEditor,
      cropSource,
      setCropSource,
      deleteRecipeDialog,
      setDeleteRecipeDialog,
    },
  };
}
