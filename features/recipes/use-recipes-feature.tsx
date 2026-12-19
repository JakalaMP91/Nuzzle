import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Clock3,
  Heart,
  Minus,
  PartyPopper,
  Pencil,
  Plus,
  ShoppingBasket,
  Trash2,
  Undo2,
  NotebookPen,
} from "lucide-react";
import { findShoppingNameMatch } from "@/lib/shopping-similarity";
import { combineRecipeVersions } from "@/lib/recipe-versions";
import { cleanRecipeCategory, findRecipeCategory, recipeFilters, removeRecipeCategory } from "@/lib/recipe-categories";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { CommentAuthor } from "@/lib/household-identity";
import { madeCount } from "@/lib/recipe-library";
import { scaleIngredientDetail, stepIngredientDetail } from "@/lib/recipe-step-amounts";
import type { DiaryRecipe } from "@/lib/diary-display";
import { type Ingredient, type Recipe, type RecipeStep, recipeIcons, recipeItemFromIngredient } from "./model";
import { Shelf } from "@/features/shared/shelf";
import type { ActionToast } from "@/features/shared/action-toast";
import type { ShoppingItem } from "@/features/shopping/model";
import type { useShoppingFeature } from "@/features/shopping/use-shopping-feature";
import { EditableProductGlyph } from "@/features/shopping/product-glyph";
import { RecipeIngredientTile, RecipeSourceLine, StarRating, HighlightedInstruction } from "./recipe-details";
import type { useRecipesState } from "./use-recipes-state";
import { RecipeLibrary } from "./recipe-library";
import { useRecipeEditor } from "./use-recipe-editor";

type RecipeShopping = Pick<
  ReturnType<typeof useShoppingFeature>,
  "openRecipeProductIcon" | "openRecipeItemEditor" | "addRecipeItems"
> & {
  items: ShoppingItem[];
  pantry: ShoppingItem[];
};

export function useRecipesFeature(
  state: ReturnType<typeof useRecipesState>,
  {
    query,
    commentAuthor,
    toast,
    shopping,
    onDiaryRecipe,
    openShopping,
  }: {
    query: string;
    commentAuthor: CommentAuthor | null;
    toast: ActionToast;
    shopping: RecipeShopping;
    onDiaryRecipe: (recipe: DiaryRecipe) => void;
    openShopping: () => void;
  },
) {
  const { recipes, setRecipes, customCategories, setCustomCategories } = state.data;
  const {
    category,
    setCategory,
    recipeSort,
    setRecipeSort,
    introducedRecipeIds,
    setIntroducedRecipeIds,
    viewedRecipeIds,
    setViewedRecipeIds,
  } = state.preferences;
  const {
    recipeServingsOverride,
    setRecipeServingsOverride,
    selectedRecipeId,
    setSelectedRecipeId,
    recipeImageOpen,
    setRecipeImageOpen,
    shoppingDialog,
    setShoppingDialog,
    categoryDialog,
    setCategoryDialog,
  } = state.navigation;
  const { items, pantry, openRecipeProductIcon, addRecipeItems } = shopping;
  const { showNotice, setNotice } = toast;
  const [selectedVersionIds, setSelectedVersionIds] = useState<string[]>([]);
  const [pendingCategoryDeletion, setPendingCategoryDeletion] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [selectedIngredients, setSelectedIngredients] = useState<string[]>([]);
  const [pendingRecipeItems, setPendingRecipeItems] = useState<Record<string, ShoppingItem>>({});
  const [openRecipeShelves, setOpenRecipeShelves] = useState({ optional: true, pantry: false, skipped: false });
  const [celebration, setCelebration] = useState(false);

  useEffect(() => {
    if (!celebration) return;
    const timeout = window.setTimeout(() => setCelebration(false), 3500);
    return () => window.clearTimeout(timeout);
  }, [celebration]);

  const selectedRecipe = recipes.find((recipe) => recipe.id === selectedRecipeId) ?? null;
  const selectedVersions = selectedRecipe?.versions?.filter((version) => selectedVersionIds.includes(version.id)) ?? [];
  const combinedRecipe = selectedRecipe
    ? combineRecipeVersions(selectedRecipe.ingredients, selectedRecipe.steps ?? [], selectedVersions)
    : null;
  const baseServings = selectedRecipe?.servings && selectedRecipe.servings > 0 ? selectedRecipe.servings : null;
  const shownServings = recipeServingsOverride ?? baseServings;
  const servingFactor = baseServings && shownServings ? shownServings / baseServings : 1;
  const recipeIngredients = (combinedRecipe?.ingredients ?? []).map((ingredient) => ({
    ...ingredient,
    detail: scaleIngredientDetail(ingredient.detail, servingFactor),
  }));
  const recipeSteps = combinedRecipe?.steps ?? [];
  const recipeShoppingIngredients = recipeIngredients;

  const chosenRecipeIngredients = recipeShoppingIngredients.filter((ingredient) =>
    selectedIngredients.includes(ingredient.id),
  );
  const optionalRecipeIngredients = recipeShoppingIngredients.filter(
    (ingredient) => !selectedIngredients.includes(ingredient.id) && ingredient.optional,
  );
  const pantryRecipeIngredients = recipeShoppingIngredients.filter(
    (ingredient) => !selectedIngredients.includes(ingredient.id) && !ingredient.optional && ingredient.pantry,
  );
  const skippedRecipeIngredients = recipeShoppingIngredients.filter(
    (ingredient) => !selectedIngredients.includes(ingredient.id) && !ingredient.optional && !ingredient.pantry,
  );
  const shoppingNameMatch = (ingredient: Ingredient) =>
    findShoppingNameMatch(
      pendingRecipeItems[ingredient.id]?.name ?? ingredient.name,
      items.map((item) => item.name),
    );

  const libraryCategories = useMemo(
    () =>
      [...new Set([...recipes.flatMap((recipe) => recipe.categories), ...customCategories])].filter(
        (name) => name && !findRecipeCategory(name, recipeFilters),
      ),
    [recipes, customCategories],
  );

  const editor = useRecipeEditor(state, {
    pantry,
    commentAuthor,
    showNotice,
    libraryCategories,
    selectedVersionIds,
    categoryInput: [newCategory, setNewCategory],
  });
  const { openRecipeEditor, openImportDialog, closeImportDialog } = editor;

  function openRecipeItemEditor(ingredient: Ingredient) {
    if (!selectedRecipe) return;
    const pending = pendingRecipeItems[ingredient.id];
    shopping.openRecipeItemEditor(
      pending ?? recipeItemFromIngredient(ingredient, selectedRecipe.title),
      pending,
      (item) => {
        setPendingRecipeItems((current) => ({ ...current, [ingredient.id]: item }));
      },
    );
  }

  function patchRecipe(recipeId: string, patch: Partial<Recipe>) {
    setRecipes((current) => current.map((recipe) => (recipe.id === recipeId ? { ...recipe, ...patch } : recipe)));
  }
  function markPrepared() {
    if (!selectedRecipe) return;
    patchRecipe(selectedRecipe.id, {
      prepared: madeCount(selectedRecipe) + 1,
      cooked: undefined,
      baked: undefined,
      lastPrepared: "heute",
    });
    setCelebration(true);
    showNotice(`${selectedRecipe.title} geschafft – großartig!`);
  }
  function openShoppingSelection() {
    if (!selectedRecipe) return;
    setSelectedIngredients(
      recipeIngredients
        .filter((ingredient) => !ingredient.pantry && !ingredient.optional)
        .map((ingredient) => ingredient.id),
    );
    setPendingRecipeItems(
      Object.fromEntries(
        recipeIngredients.map((ingredient) => [
          ingredient.id,
          recipeItemFromIngredient(ingredient, selectedRecipe.title),
        ]),
      ),
    );
    setShoppingDialog(true);
  }
  function chooseRecipeVersion(versionId: string | null) {
    if (!selectedRecipe) return;
    const ids =
      versionId === null
        ? []
        : selectedVersionIds.includes(versionId)
          ? selectedVersionIds.filter((id) => id !== versionId)
          : [...selectedVersionIds, versionId];
    const versions = selectedRecipe.versions?.filter((version) => ids.includes(version.id)) ?? [];
    const result = combineRecipeVersions(selectedRecipe.ingredients, selectedRecipe.steps ?? [], versions);
    const nextIds = result.compatible ? ids : versionId ? [versionId] : [];
    const nextRecipe = result.compatible
      ? result
      : combineRecipeVersions(
          selectedRecipe.ingredients,
          selectedRecipe.steps ?? [],
          selectedRecipe.versions?.filter((version) => nextIds.includes(version.id)) ?? [],
        );
    if (!result.compatible)
      showNotice("Diese Varianten ändern dieselbe Zutat oder denselben Schritt. Zur gewählten Variante gewechselt.");
    setSelectedVersionIds(nextIds);
    setSelectedIngredients(
      nextRecipe.ingredients
        .filter((ingredient) => !ingredient.pantry && !ingredient.optional)
        .map((ingredient) => ingredient.id),
    );
    setPendingRecipeItems(
      Object.fromEntries(
        nextRecipe.ingredients.map((ingredient) => [
          ingredient.id,
          recipeItemFromIngredient(
            { ...ingredient, detail: scaleIngredientDetail(ingredient.detail, servingFactor) },
            selectedRecipe.title,
          ),
        ]),
      ),
    );
  }
  function toggleRecipeIngredient(id: string) {
    setSelectedIngredients((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    );
  }
  function addRecipeIngredients() {
    if (!selectedRecipe) return;
    const additions: ShoppingItem[] = recipeShoppingIngredients
      .filter((ingredient) => selectedIngredients.includes(ingredient.id))
      .map((ingredient, index) => ({
        ...(pendingRecipeItems[ingredient.id] ?? recipeItemFromIngredient(ingredient, selectedRecipe.title)),
        id: Date.now() + index,
        addedAt: Date.now() + index,
        createdBy: commentAuthor ?? undefined,
      }));
    addRecipeItems(additions);
    setShoppingDialog(false);
    setSelectedRecipeId(null);
    openShopping();
    setNotice(`${additions.length} Zutaten hinzugefügt`);
  }
  function createCategory() {
    const clean = cleanRecipeCategory(newCategory);
    if (!clean) return;
    const existing = findRecipeCategory(clean, libraryCategories);
    if (!existing) setCustomCategories((current) => [...current, clean]);
    setCategory(existing ?? clean);
    setNewCategory("");
    setCategoryDialog(false);
  }
  function deleteCategory(name: string) {
    setCustomCategories((current) => removeRecipeCategory(current, name));
    setRecipes((current) =>
      current.map((recipe) => {
        const categories = removeRecipeCategory(recipe.categories, name);
        return categories === recipe.categories ? recipe : { ...recipe, categories };
      }),
    );
    editor.removeDraftCategory(name);
    if (findRecipeCategory(category, [name])) setCategory("Alle");
    setPendingCategoryDeletion("");
    showNotice(`Kategorie „${name}“ gelöscht`);
  }

  function openRecipe(id: string) {
    setSelectedVersionIds([]);
    setViewedRecipeIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
    setSelectedRecipeId(id);
  }

  function manageCategories() {
    setNewCategory("");
    setPendingCategoryDeletion("");
    setCategoryDialog(true);
  }

  const surface = (
    <RecipeLibrary
      recipes={recipes}
      viewer={commentAuthor}
      seen={{ introducedRecipeIds, viewedRecipeIds, setIntroducedRecipeIds }}
      categories={libraryCategories}
      controls={{ query, category, sort: recipeSort }}
      actions={{
        changeCategory: setCategory,
        changeSort: setRecipeSort,
        manageCategories,
        openRecipe,
        toggleFavorite: (recipe) => patchRecipe(recipe.id, { favorite: !recipe.favorite }),
      }}
    />
  );

  const editorDialogs = (
    <>
      {editor.dialogs}
      <Dialog open={categoryDialog} onOpenChange={setCategoryDialog}>
        <DialogContent className="add-dialog">
          <DialogHeader>
            <DialogTitle>{pendingCategoryDeletion ? "Kategorie löschen?" : "Rezeptkategorien verwalten"}</DialogTitle>
            <DialogDescription>
              {pendingCategoryDeletion
                ? `„${pendingCategoryDeletion}“ wird aus allen Rezepten entfernt. Die Rezepte bleiben erhalten.`
                : "Lege Kategorien für das Kochbuch an oder entferne sie."}
            </DialogDescription>
          </DialogHeader>
          {pendingCategoryDeletion ? (
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPendingCategoryDeletion("")}>
                Abbrechen
              </Button>
              <Button type="button" variant="destructive" onClick={() => deleteCategory(pendingCategoryDeletion)}>
                Kategorie löschen
              </Button>
            </DialogFooter>
          ) : (
            <>
              {libraryCategories.length > 0 && (
                <ul className="recipe-category-list" aria-label="Vorhandene Kategorien">
                  {[...libraryCategories]
                    .sort((a, b) => a.localeCompare(b, "de"))
                    .map((name) => (
                      <li key={name}>
                        <span>{name}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Kategorie ${name} löschen`}
                          onClick={() => setPendingCategoryDeletion(name)}
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    ))}
                </ul>
              )}
              <div className="dialog-fields">
                <div>
                  <Label htmlFor="category-name">Neue Kategorie</Label>
                  <Input
                    id="category-name"
                    value={newCategory}
                    maxLength={60}
                    onChange={(event) => setNewCategory(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") createCategory();
                    }}
                    placeholder="z. B. Feierabend"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" onClick={createCategory} disabled={!cleanRecipeCategory(newCategory)}>
                  Kategorie anlegen
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );

  const dialogs = (
    <>
      <Sheet open={Boolean(selectedRecipe)} onOpenChange={(open) => !open && setSelectedRecipeId(null)}>
        <SheetContent className="recipe-sheet" side="right" showCloseButton={false}>
          {selectedRecipe && (
            <>
              <div className="recipe-sheet-scroll recipe-sheet-scroll--full">
                <div className={`sheet-hero ${selectedRecipe.image ? "has-image" : ""}`}>
                  <button className="recipe-back" type="button" onClick={() => setSelectedRecipeId(null)}>
                    <ArrowLeft />
                    Kochbuch
                  </button>
                  {selectedRecipe.image ? (
                    <button
                      className="recipe-image-open"
                      type="button"
                      aria-label={`Bild von ${selectedRecipe.title} vergrößern`}
                      onClick={() => setRecipeImageOpen(true)}
                    >
                      <img src={selectedRecipe.image} alt="" />
                    </button>
                  ) : (
                    (() => {
                      const Icon = recipeIcons[selectedRecipe.icon];
                      return <Icon />;
                    })()
                  )}
                </div>
                <SheetHeader className="recipe-sheet-header">
                  <div className="sheet-title-row">
                    <div>
                      <div className="recipe-tags">
                        {selectedRecipe.categories.map((entry) => (
                          <span key={entry}>{entry}</span>
                        ))}
                      </div>
                      <SheetTitle>{selectedRecipe.title}</SheetTitle>
                    </div>
                    <div className="detail-actions">
                      <button className="detail-edit" type="button" onClick={() => openRecipeEditor(selectedRecipe)}>
                        <Pencil />
                        <span className="sr-only">Rezept bearbeiten</span>
                      </button>
                      <button
                        className={`detail-favorite ${selectedRecipe.favorite ? "active" : ""}`}
                        type="button"
                        onClick={() => patchRecipe(selectedRecipe.id, { favorite: !selectedRecipe.favorite })}
                      >
                        <Heart />
                        <span className="sr-only">Lieblingsrezept umschalten</span>
                      </button>
                    </div>
                  </div>
                  <SheetDescription>{selectedRecipe.description}</SheetDescription>
                  <RecipeSourceLine recipe={selectedRecipe} />
                </SheetHeader>
                {(selectedRecipe.versions?.length ?? 0) > 0 && (
                  <div className="recipe-version-tabs recipe-version-tabs--detail" aria-label="Rezeptversion wählen">
                    <button
                      type="button"
                      className={selectedVersionIds.length === 0 ? "active" : ""}
                      onClick={() => chooseRecipeVersion(null)}
                    >
                      Grundrezept
                    </button>
                    {selectedRecipe.versions?.map((version) => (
                      <button
                        type="button"
                        aria-pressed={selectedVersionIds.includes(version.id)}
                        className={selectedVersionIds.includes(version.id) ? "active" : ""}
                        onClick={() => chooseRecipeVersion(version.id)}
                        key={version.id}
                      >
                        {version.title}
                      </button>
                    ))}
                  </div>
                )}
                {selectedVersionIds.length > 1 && (
                  <p className="recipe-combination-note">{selectedVersionIds.length} Varianten kombiniert</p>
                )}
                {(selectedRecipe.minutes != null || selectedRecipe.servings != null) && (
                  <div className="detail-meta">
                    {selectedRecipe.minutes != null && (
                      <span>
                        <Clock3 />
                        {selectedRecipe.minutes} Min.
                      </span>
                    )}
                    {baseServings !== null && shownServings !== null && (
                      <div className="recipe-portions" role="group" aria-label="Portionen anpassen">
                        <button
                          type="button"
                          aria-label="Portionen verringern"
                          disabled={shownServings <= 1}
                          onClick={() => setRecipeServingsOverride(Math.max(1, shownServings - 1))}
                        >
                          <Minus />
                        </button>
                        <strong>{shownServings} Portionen</strong>
                        <button
                          type="button"
                          aria-label="Portionen erhöhen"
                          disabled={shownServings >= 100}
                          onClick={() => setRecipeServingsOverride(Math.min(100, shownServings + 1))}
                        >
                          <Plus />
                        </button>
                      </div>
                    )}
                  </div>
                )}
                <div className="diary-recipe-action">
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => {
                      onDiaryRecipe({
                        id: selectedRecipe.id,
                        title: selectedRecipe.title,
                        servings: shownServings,
                        ingredients: recipeIngredients,
                      });
                      setSelectedRecipeId(null);
                    }}
                  >
                    <NotebookPen />
                    Ins Tagebuch übernehmen
                  </Button>
                </div>
                <section className="rating-block">
                  <div>
                    <span>Deine Bewertung</span>
                    <StarRating
                      value={selectedRecipe.rating}
                      onChange={(rating) => patchRecipe(selectedRecipe.id, { rating })}
                    />
                    {selectedRecipe.rating > 0 && (
                      <Button
                        className="recipe-rating-reset"
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => patchRecipe(selectedRecipe.id, { rating: 0 })}
                      >
                        <Undo2 />
                        Bewertung zurücksetzen
                      </Button>
                    )}
                  </div>
                  <div className="made-count">
                    <strong>{madeCount(selectedRecipe)}×</strong>
                    <span>
                      zubereitet{selectedRecipe.lastPrepared ? ` · zuletzt ${selectedRecipe.lastPrepared}` : ""}
                    </span>
                  </div>
                </section>
                <section className="ingredient-section">
                  <div className="section-title">
                    <h3>Zutaten</h3>
                    {shownServings !== null && <span>für {shownServings}</span>}
                  </div>
                  {recipeIngredients.map((ingredient) => (
                    <div className="ingredient-row" key={ingredient.id}>
                      <EditableProductGlyph
                        name={ingredient.name}
                        onEdit={() => openRecipeProductIcon(ingredient.name)}
                      />
                      <div>
                        <strong>{ingredient.name}</strong>
                        <span>{ingredient.detail}</span>
                      </div>
                      {ingredient.pantry && <em>Immer da</em>}
                      {ingredient.optional && <em>Optional</em>}
                    </div>
                  ))}
                  {servingFactor !== 1 && (
                    <p className="recipe-scaling-note">
                      Zutatenmengen angepasst. Mengen im Zubereitungstext und nicht eindeutig erkennbare Angaben bitte
                      prüfen.
                    </p>
                  )}
                </section>
                {recipeSteps.length > 0 && (
                  <section className="recipe-method" aria-label="Rezeptübersicht">
                    <div className="section-title">
                      <h3>Zubereitung</h3>
                      <span>{recipeSteps.length} Schritte</span>
                    </div>
                    <div className="recipe-table">
                      {recipeSteps.map((step, index) => (
                        <div className="recipe-table-row" key={step.id}>
                          <div className="recipe-table-ingredients">
                            <span className="recipe-step-number">{index + 1}</span>
                            {(step.inputStepIds ?? [])
                              .map((id) => recipeSteps.find((previous) => previous.id === id))
                              .filter((previous): previous is RecipeStep => Boolean(previous?.output))
                              .map((previous) => (
                                <div className="recipe-step-input" key={previous.id}>
                                  <span>↳</span>
                                  <strong>{previous.output}</strong>
                                </div>
                              ))}
                            {step.ingredientIds
                              .map((id) => recipeIngredients.find((ingredient) => ingredient.id === id))
                              .filter((ingredient): ingredient is Ingredient => Boolean(ingredient))
                              .map((ingredient) => (
                                <div className="recipe-table-ingredient" key={ingredient.id}>
                                  <EditableProductGlyph
                                    name={ingredient.name}
                                    onEdit={() => openRecipeProductIcon(ingredient.name)}
                                  />
                                  <span>
                                    <strong>{ingredient.name}</strong>
                                    <small>
                                      {stepIngredientDetail(
                                        step,
                                        combinedRecipe?.ingredients.find((entry) => entry.id === ingredient.id) ??
                                          ingredient,
                                        recipeSteps,
                                        servingFactor,
                                      )}
                                      {ingredient.optional ? " · optional" : ""}
                                    </small>
                                  </span>
                                </div>
                              ))}
                          </div>
                          <div className="recipe-step-instruction">
                            <HighlightedInstruction text={step.text} />
                            {step.output && (
                              <div className="recipe-step-output">
                                <span>Ergebnis</span>
                                <strong>{step.output}</strong>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
              <SheetFooter className="recipe-sheet-footer">
                <Button size="lg" onClick={openShoppingSelection}>
                  <ShoppingBasket />
                  Zutaten einkaufen
                </Button>
                <Button className="celebrate-button" size="lg" variant="outline" onClick={markPrepared}>
                  <PartyPopper />
                  Geschafft!
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={recipeImageOpen && Boolean(selectedRecipe?.image)} onOpenChange={setRecipeImageOpen}>
        <DialogContent className="recipe-image-dialog" showCloseButton={false}>
          <DialogTitle className="sr-only">Bild von {selectedRecipe?.title}</DialogTitle>
          <DialogDescription className="sr-only">
            Erneut auf das Bild klicken, um zur Rezeptansicht zurückzukehren.
          </DialogDescription>
          {selectedRecipe?.image && (
            <button
              type="button"
              className="recipe-image-close"
              onClick={() => setRecipeImageOpen(false)}
              aria-label="Bild schließen und zum Rezept zurückkehren"
            >
              <img src={selectedRecipe.image} alt={selectedRecipe.title} />
              <span aria-hidden="true">Zum Schließen tippen</span>
            </button>
          )}
        </DialogContent>
      </Dialog>

      <Sheet open={shoppingDialog} onOpenChange={setShoppingDialog}>
        <SheetContent className="editor-sheet recipe-shopping-sheet" side="right" showCloseButton={false}>
          <SheetHeader className="editor-sheet-header">
            <button className="editor-back" type="button" onClick={() => setShoppingDialog(false)}>
              <ArrowLeft />
              Rezept
            </button>
            <SheetTitle>Zutaten einkaufen</SheetTitle>
            <SheetDescription className="sr-only">Zutaten für den Einkaufszettel auswählen.</SheetDescription>
          </SheetHeader>
          {selectedRecipe && (
            <div className="editor-sheet-scroll recipe-shopping-scroll">
              {(selectedRecipe.versions?.length ?? 0) > 0 && (
                <div className="recipe-version-tabs recipe-version-tabs--detail" aria-label="Rezeptversion wählen">
                  <button
                    type="button"
                    className={selectedVersionIds.length === 0 ? "active" : ""}
                    onClick={() => chooseRecipeVersion(null)}
                  >
                    Grundrezept
                  </button>
                  {selectedRecipe.versions?.map((version) => (
                    <button
                      type="button"
                      aria-pressed={selectedVersionIds.includes(version.id)}
                      className={selectedVersionIds.includes(version.id) ? "active" : ""}
                      onClick={() => chooseRecipeVersion(version.id)}
                      key={version.id}
                    >
                      {version.title}
                    </button>
                  ))}
                </div>
              )}
              {selectedVersionIds.length > 1 && (
                <p className="recipe-combination-note">{selectedVersionIds.length} Varianten kombiniert</p>
              )}
              <section className="recipe-selected-ingredients">
                <div className="section-title">
                  <h3>Für den Einkaufszettel</h3>
                  <span>{chosenRecipeIngredients.length}</span>
                </div>
                {chosenRecipeIngredients.length > 0 ? (
                  <div className="recipe-shopping-grid">
                    {chosenRecipeIngredients.map((ingredient) => (
                      <RecipeIngredientTile
                        key={ingredient.id}
                        ingredient={ingredient}
                        item={pendingRecipeItems[ingredient.id]}
                        selected
                        listMatch={shoppingNameMatch(ingredient)}
                        onToggle={() => toggleRecipeIngredient(ingredient.id)}
                        onEdit={() => openRecipeItemEditor(ingredient)}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="recipe-selection-empty">Noch keine Zutaten ausgewählt.</p>
                )}
              </section>
              <div className="recipe-shopping-shelves">
                <Shelf
                  title="Optional"
                  count={optionalRecipeIngredients.length}
                  open={openRecipeShelves.optional}
                  onOpenChange={(open) => setOpenRecipeShelves((current) => ({ ...current, optional: open }))}
                >
                  <div className="recipe-shopping-grid">
                    {optionalRecipeIngredients.map((ingredient) => (
                      <RecipeIngredientTile
                        key={ingredient.id}
                        ingredient={ingredient}
                        item={pendingRecipeItems[ingredient.id]}
                        selected={false}
                        listMatch={shoppingNameMatch(ingredient)}
                        onToggle={() => toggleRecipeIngredient(ingredient.id)}
                        onEdit={() => openRecipeItemEditor(ingredient)}
                      />
                    ))}
                  </div>
                </Shelf>
                <Shelf
                  title="Immer da"
                  count={pantryRecipeIngredients.length}
                  open={openRecipeShelves.pantry}
                  onOpenChange={(open) => setOpenRecipeShelves((current) => ({ ...current, pantry: open }))}
                >
                  <div className="recipe-shopping-grid">
                    {pantryRecipeIngredients.map((ingredient) => (
                      <RecipeIngredientTile
                        key={ingredient.id}
                        ingredient={ingredient}
                        item={pendingRecipeItems[ingredient.id]}
                        selected={false}
                        listMatch={shoppingNameMatch(ingredient)}
                        onToggle={() => toggleRecipeIngredient(ingredient.id)}
                        onEdit={() => openRecipeItemEditor(ingredient)}
                      />
                    ))}
                  </div>
                </Shelf>
                {skippedRecipeIngredients.length > 0 && (
                  <Shelf
                    title="Abgewählt"
                    count={skippedRecipeIngredients.length}
                    open={openRecipeShelves.skipped}
                    onOpenChange={(open) => setOpenRecipeShelves((current) => ({ ...current, skipped: open }))}
                  >
                    <div className="recipe-shopping-grid">
                      {skippedRecipeIngredients.map((ingredient) => (
                        <RecipeIngredientTile
                          key={ingredient.id}
                          ingredient={ingredient}
                          item={pendingRecipeItems[ingredient.id]}
                          selected={false}
                          listMatch={shoppingNameMatch(ingredient)}
                          onToggle={() => toggleRecipeIngredient(ingredient.id)}
                          onEdit={() => openRecipeItemEditor(ingredient)}
                        />
                      ))}
                    </div>
                  </Shelf>
                )}
              </div>
            </div>
          )}
          <SheetFooter className="editor-sheet-footer recipe-shopping-footer">
            <Button onClick={addRecipeIngredients} disabled={chosenRecipeIngredients.length === 0}>
              <ShoppingBasket />
              {chosenRecipeIngredients.length} Zutaten hinzufügen
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );

  const celebrationOverlay = celebration && (
    <div className="celebration" role="status">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 18 }).map((_, index) => (
          <i key={index} />
        ))}
      </div>
      <PartyPopper />
      <strong>Geschafft!</strong>
      <span>Wieder etwas Leckeres auf den Tisch gebracht.</span>
    </div>
  );

  const addButton = (
    <Button className="fab" onClick={openImportDialog}>
      <Plus />
      Rezept hinzufügen
    </Button>
  );
  return { surface, addButton, editorDialogs, dialogs, celebration: celebrationOverlay, closeImportDialog };
}
