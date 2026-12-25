import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  FileText,
  ImagePlus,
  Minus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { getProductIcon } from "@/lib/product-icon";
import { isPantryIngredient } from "@/lib/pantry-match";
import {
  formatRecipeQuantity,
  parsePositiveAmount,
  parseRecipeQuantity,
  selectableShoppingUnits,
  type ShoppingUnit,
} from "@/lib/recipe-quantity";
import {
  cleanRecipeCategory,
  findRecipeCategory,
  matchImportedCategories,
  removeRecipeCategory,
} from "@/lib/recipe-categories";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  type Ingredient,
  type Recipe,
  type RecipeDraft,
  type RecipeStep,
  type RecipeVersion,
  legacyVersions,
  normalizeStepLinks,
  emptyRecipeDraft,
} from "./model";
import type { ShoppingItem } from "@/features/shopping/model";
import { ProductGlyph } from "@/features/shopping/product-glyph";
import { RecipeImageCrop } from "./recipe-image-crop";
import type { useRecipesState } from "./use-recipes-state";

export function useRecipeEditor(
  state: ReturnType<typeof useRecipesState>,
  {
    pantry,
    commentAuthor,
    showNotice,
    libraryCategories,
    selectedVersionIds,
    categoryInput,
  }: {
    pantry: ShoppingItem[];
    commentAuthor: CommentAuthor | null;
    showNotice: (message: string) => void;
    libraryCategories: string[];
    selectedVersionIds: string[];
    categoryInput: [string, (value: string) => void];
  },
) {
  const [newCategory, setNewCategory] = categoryInput;
  const { recipes, setRecipes } = state.data;
  const { editorSections, setEditorSections } = state.preferences;
  const {
    setSelectedRecipeId,
    importDialog,
    setImportDialog,
    recipeEditor,
    setRecipeEditor,
    cropSource,
    setCropSource,
    deleteRecipeDialog,
    setDeleteRecipeDialog,
  } = state.navigation;
  const importRequest = useRef(0);
  const importAbort = useRef<AbortController | null>(null);
  const [sourceRecipeImage, setSourceRecipeImage] = useState<string | null>(null);
  const [recipeDraft, setRecipeDraft] = useState<RecipeDraft>(emptyRecipeDraft);
  const [editingVersionId, setEditingVersionId] = useState<string | null>(null);
  const [editingIngredientId, setEditingIngredientId] = useState<string | null>(null);
  const [ingredientName, setIngredientName] = useState("");
  const [ingredientAmount, setIngredientAmount] = useState("");
  const [ingredientUnit, setIngredientUnit] = useState<ShoppingUnit>("Stk");
  const [ingredientDetail, setIngredientDetail] = useState("");
  const [ingredientOptional, setIngredientOptional] = useState(false);
  const [pantryChoice, setIngredientPantry] = useState<boolean | null>(null);
  const ingredientPantry =
    pantryChoice ??
    isPantryIngredient(
      ingredientName,
      pantry.map((item) => item.name),
    );
  const [stepText, setStepText] = useState("");
  const [stepIngredientIds, setStepIngredientIds] = useState<string[]>([]);
  const [stepOutput, setStepOutput] = useState("");
  const [stepInputStepIds, setStepInputStepIds] = useState<string[]>([]);
  const [importText, setImportText] = useState("");
  const [importUrl, setImportUrl] = useState("");
  const [importFiles, setImportFiles] = useState<File[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState("");

  const activeDraftVersion = recipeDraft.versions.find((version) => version.id === editingVersionId);
  const draftIngredients = activeDraftVersion?.ingredients ?? recipeDraft.ingredients;
  const draftSteps = activeDraftVersion?.steps ?? recipeDraft.steps;

  function addDraftCategory() {
    const clean = cleanRecipeCategory(newCategory);
    if (!clean) return;
    const chosen = findRecipeCategory(clean, libraryCategories) ?? clean;
    setRecipeDraft((current) =>
      findRecipeCategory(chosen, current.categories)
        ? current
        : { ...current, categories: [...current.categories, chosen] },
    );
    setNewCategory("");
  }

  function closeImportDialog() {
    importRequest.current += 1;
    importAbort.current?.abort();
    importAbort.current = null;
    setImportDialog(false);
  }
  function openImportDialog() {
    importRequest.current += 1;
    importAbort.current?.abort();
    importAbort.current = null;
    setImportText("");
    setImportUrl("");
    setImportFiles([]);
    setImportError("");
    setImportBusy(false);
    setImportDialog(true);
  }
  function openRecipeEditor(recipe?: Recipe) {
    setSourceRecipeImage(null);
    setRecipeDraft(
      recipe
        ? {
            id: recipe.id,
            title: recipe.title,
            description: recipe.description,
            categories: [...recipe.categories],
            minutes: recipe.minutes ?? null,
            servings: recipe.servings ?? null,
            prepared: madeCount(recipe),
            ingredients: [...recipe.ingredients],
            steps: [...(recipe.steps ?? [])],
            versions: legacyVersions(recipe),
            image: recipe.image,
            sourceUrl: recipe.sourceUrl,
            sourceType: recipe.sourceType,
          }
        : { ...emptyRecipeDraft, categories: [], ingredients: [], steps: [], versions: [], sourceType: "manual" },
    );
    setEditingVersionId(recipe && selectedVersionIds.length === 1 ? selectedVersionIds[0] : null);
    resetIngredientEntry();
    setStepText("");
    setStepIngredientIds([]);
    setStepOutput("");
    setStepInputStepIds([]);
    closeImportDialog();
    setSelectedRecipeId(null);
    setRecipeEditor(true);
  }
  function updateDraftContent(
    change: (ingredients: Ingredient[], steps: RecipeStep[]) => { ingredients: Ingredient[]; steps: RecipeStep[] },
  ) {
    setRecipeDraft((current) => {
      if (!editingVersionId) return { ...current, ...change(current.ingredients, current.steps) };
      return {
        ...current,
        versions: current.versions.map((version) =>
          version.id === editingVersionId ? { ...version, ...change(version.ingredients, version.steps) } : version,
        ),
      };
    });
  }
  function switchDraftVersion(id: string | null) {
    setEditingVersionId(id);
    resetIngredientEntry();
    setStepText("");
    setStepIngredientIds([]);
    setStepOutput("");
    setStepInputStepIds([]);
  }
  function addDraftVersion() {
    const id = crypto.randomUUID();
    setRecipeDraft((current) => ({
      ...current,
      versions: [
        ...current.versions,
        {
          id,
          title: `Variante ${current.versions.length + 1}`,
          ingredients: current.ingredients.map((ingredient) => ({ ...ingredient })),
          steps: current.steps.map((step) => ({
            ...step,
            ingredientIds: [...step.ingredientIds],
            inputStepIds: [...(step.inputStepIds ?? [])],
          })),
        },
      ],
    }));
    switchDraftVersion(id);
  }
  function resetIngredientEntry() {
    setEditingIngredientId(null);
    setIngredientName("");
    setIngredientAmount("");
    setIngredientUnit("Stk");
    setIngredientDetail("");
    setIngredientOptional(false);
    setIngredientPantry(null);
  }
  function editDraftIngredient(ingredient: Ingredient) {
    const quantity = parseRecipeQuantity(ingredient.detail);
    setEditingIngredientId(ingredient.id);
    setIngredientName(ingredient.name);
    setIngredientAmount(quantity.amount !== undefined ? String(quantity.amount).replace(".", ",") : "");
    setIngredientUnit(quantity.unit ?? "Stk");
    setIngredientDetail(quantity.remainder);
    setIngredientOptional(Boolean(ingredient.optional));
    setIngredientPantry(Boolean(ingredient.pantry));
    requestAnimationFrame(() =>
      document.getElementById("recipe-ingredient-entry")?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
  }
  function addDraftIngredient() {
    if (!ingredientName.trim() || (ingredientAmount.trim() && parsePositiveAmount(ingredientAmount) === null)) return;
    const amount = parsePositiveAmount(ingredientAmount) ?? undefined;
    const ingredient: Ingredient = {
      id: editingIngredientId ?? crypto.randomUUID(),
      name: ingredientName.trim(),
      detail: formatRecipeQuantity(amount, ingredientUnit, ingredientDetail.trim() || (amount ? "" : "nach Bedarf")),
      icon: getProductIcon(ingredientName),
      optional: ingredientOptional || undefined,
      pantry: ingredientPantry || undefined,
    };
    updateDraftContent((ingredients, steps) => ({
      ingredients: editingIngredientId
        ? ingredients.map((entry) => (entry.id === editingIngredientId ? ingredient : entry))
        : [...ingredients, ingredient],
      steps,
    }));
    resetIngredientEntry();
  }
  function addDraftStep() {
    if (!stepText.trim()) return;
    updateDraftContent((ingredients, steps) => ({
      ingredients,
      steps: [
        ...steps,
        {
          id: crypto.randomUUID(),
          text: stepText.trim(),
          ingredientIds: stepIngredientIds,
          output: stepOutput.trim() || undefined,
          inputStepIds: stepInputStepIds,
        },
      ],
    }));
    setStepText("");
    setStepIngredientIds([]);
    setStepOutput("");
    setStepInputStepIds([]);
  }
  function moveDraftStep(index: number, direction: -1 | 1) {
    updateDraftContent((ingredients, currentSteps) => {
      const steps = [...currentSteps];
      const target = index + direction;
      if (target < 0 || target >= steps.length) return { ingredients, steps };
      [steps[index], steps[target]] = [steps[target], steps[index]];
      return { ingredients, steps: normalizeStepLinks(steps) };
    });
  }
  function saveRecipe() {
    if (
      !recipeDraft.title.trim() ||
      (editingIngredientId &&
        (!ingredientName.trim() || Boolean(ingredientAmount.trim() && parsePositiveAmount(ingredientAmount) === null)))
    )
      return;
    const previous = recipes.find((recipe) => recipe.id === recipeDraft.id);
    const pendingIngredient = (entry: Ingredient) =>
      entry.id === editingIngredientId
        ? {
            ...entry,
            name: ingredientName.trim(),
            detail: formatRecipeQuantity(
              parsePositiveAmount(ingredientAmount) ?? undefined,
              ingredientUnit,
              ingredientDetail.trim() || (ingredientAmount.trim() ? "" : "nach Bedarf"),
            ),
            icon: getProductIcon(ingredientName),
            optional: ingredientOptional || undefined,
            pantry: ingredientPantry || undefined,
          }
        : entry;
    const ingredients =
      editingIngredientId && !editingVersionId
        ? recipeDraft.ingredients.map(pendingIngredient)
        : recipeDraft.ingredients;
    const versions = recipeDraft.versions.map((version) => ({
      ...version,
      title: version.title.trim() || "Variante",
      ingredients:
        editingIngredientId && editingVersionId === version.id
          ? version.ingredients.map(pendingIngredient)
          : version.ingredients,
      steps: normalizeStepLinks(version.steps),
    }));
    const next: Recipe = {
      id: recipeDraft.id ?? `${Date.now()}`,
      createdBy: recipeDraft.id ? previous?.createdBy : (commentAuthor ?? undefined),
      createdAt: previous?.createdAt ?? (previous ? undefined : Date.now()),
      title: recipeDraft.title.trim(),
      description: recipeDraft.description.trim(),
      categories: recipeDraft.categories,
      minutes: recipeDraft.minutes,
      servings: recipeDraft.servings,
      ingredients,
      steps: normalizeStepLinks(recipeDraft.steps),
      versions,
      image: recipeDraft.image,
      sourceUrl: recipeDraft.sourceUrl,
      sourceType: recipeDraft.sourceType ?? "manual",
      icon: previous?.icon ?? "pot",
      rating: previous?.rating ?? 0,
      favorite: previous?.favorite ?? false,
      tryLater: previous?.tryLater ?? true,
      prepared: recipeDraft.prepared,
      lastPrepared: previous?.lastPrepared,
    };
    setRecipes((current) =>
      previous ? current.map((recipe) => (recipe.id === previous.id ? next : recipe)) : [next, ...current],
    );
    resetIngredientEntry();
    setRecipeEditor(false);
    showNotice(previous ? "Rezept aktualisiert" : "Rezept angelegt");
  }
  function deleteRecipe() {
    if (!recipeDraft.id) return;
    setRecipes((current) => current.filter((recipe) => recipe.id !== recipeDraft.id));
    setSelectedRecipeId(null);
    setDeleteRecipeDialog(false);
    setRecipeEditor(false);
    showNotice("Rezept gelöscht");
  }
  function loadRecipeImage(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 20_000_000) {
      showNotice("Bitte ein Bild bis 20 MB wählen");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setCropSource(String(reader.result));
    reader.readAsDataURL(file);
  }
  async function importRecipe() {
    if (!importText.trim() && !importUrl.trim() && importFiles.length === 0) return;
    const request = ++importRequest.current;
    const controller = new AbortController();
    importAbort.current = controller;
    setImportBusy(true);
    setImportError("");
    try {
      const pastedUrl = /^https?:\/\/\S+$/i.test(importText.trim()) && !importUrl.trim() ? importText.trim() : "";
      const url = importUrl.trim() || pastedUrl;
      const importMimeType = (file: File) => file.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : "");
      if (
        importFiles.length > 4 ||
        importFiles.some(
          (file) => !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(importMimeType(file)),
        ) ||
        importFiles.reduce((sum, file) => sum + file.size, 0) > 7_000_000
      )
        throw new Error("Bitte höchstens vier Bilder oder PDFs mit zusammen maximal 7 MB wählen.");
      const images = await Promise.all(
        importFiles.map(async (file) => ({
          mimeType: importMimeType(file),
          data: (
            await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = () => reject(new Error("Datei konnte nicht gelesen werden."));
              reader.readAsDataURL(file);
            })
          ).split(",")[1],
        })),
      );
      if (request !== importRequest.current) return;
      const existingCategories = libraryCategories.map(cleanRecipeCategory).filter(Boolean).slice(0, 500);
      const response = await fetch("/api/recipe-import", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: pastedUrl ? "" : importText.trim(), url, images, existingCategories }),
      });
      const result = (await response.json()) as {
        error?: string;
        recipe: unknown;
        sourceUrl?: string;
        sourceImage?: string | null;
      };
      if (request !== importRequest.current) return;
      if (!response.ok) throw new Error(result.error || "Das Rezept konnte nicht erkannt werden.");
      type RawIngredient = { name: string; detail: string; optional: boolean };
      type RawStep = {
        text: string;
        ingredientIndexes: number[];
        ingredientAmounts?: { ingredientIndex: number; detail: string }[];
        output?: string;
        inputStepIndexes?: number[];
      };
      const raw = result.recipe as {
        title: string;
        description: string;
        minutes: number | null;
        servings: number | null;
        categories: string[];
        ingredients: RawIngredient[];
        steps: RawStep[];
        versions?: { title: string; ingredients: RawIngredient[]; steps: RawStep[] }[];
        variants?: {
          title: string;
          replacesIngredientIndexes: number[];
          alternatives: { label: string; ingredients: RawIngredient[] }[];
        }[];
      };
      const pantryNames = pantry.map((item) => item.name);
      const mapIngredients = (entries: RawIngredient[]): Ingredient[] =>
        entries.map((entry) => ({
          id: crypto.randomUUID(),
          name: entry.name,
          detail: entry.detail,
          icon: getProductIcon(entry.name),
          optional: entry.optional || undefined,
          pantry: isPantryIngredient(entry.name, pantryNames) || undefined,
        }));
      const mapSteps = (entries: RawStep[], ingredientList: Ingredient[]): RecipeStep[] => {
        const ids = entries.map(() => crypto.randomUUID());
        return entries.map((entry, index) => ({
          id: ids[index],
          text: entry.text,
          ingredientIds: entry.ingredientIndexes
            .map((ingredientIndex) => ingredientList[ingredientIndex]?.id)
            .filter((id): id is string => Boolean(id)),
          ingredientAmounts: Object.fromEntries(
            (entry.ingredientAmounts ?? [])
              .filter((amount) => ingredientList[amount.ingredientIndex])
              .map((amount) => [ingredientList[amount.ingredientIndex].id, amount.detail]),
          ),
          output: entry.output?.trim() || undefined,
          inputStepIds: (entry.inputStepIndexes ?? [])
            .filter((stepIndex) => stepIndex >= 0 && stepIndex < index)
            .map((stepIndex) => ids[stepIndex]),
        }));
      };
      const ingredients = mapIngredients(raw.ingredients);
      const steps = mapSteps(raw.steps, ingredients);
      const versions: RecipeVersion[] = (raw.versions ?? []).map((entry) => {
        const versionIngredients = mapIngredients(entry.ingredients);
        return {
          id: crypto.randomUUID(),
          title: entry.title,
          ingredients: versionIngredients,
          steps: mapSteps(entry.steps, versionIngredients),
        };
      });
      for (const group of raw.variants ?? [])
        for (const alternative of group.alternatives) {
          const replacementIds = new Set(group.replacesIngredientIndexes.map((index) => ingredients[index]?.id));
          const alternatives = mapIngredients(alternative.ingredients);
          const singleReplacement = replacementIds.size === 1 && alternatives.length === 1;
          const versionIngredients = singleReplacement
            ? ingredients.map((ingredient) =>
                replacementIds.has(ingredient.id) ? { ...alternatives[0], id: ingredient.id } : ingredient,
              )
            : [...ingredients.filter((ingredient) => !replacementIds.has(ingredient.id)), ...alternatives];
          const versionSteps = singleReplacement
            ? steps.map((step) => ({
                ...step,
                ingredientAmounts: step.ingredientAmounts
                  ? Object.fromEntries(Object.entries(step.ingredientAmounts).filter(([id]) => !replacementIds.has(id)))
                  : undefined,
                ingredientIds: [...step.ingredientIds],
              }))
            : steps.map((step) => ({
                ...step,
                ingredientAmounts: step.ingredientAmounts
                  ? Object.fromEntries(Object.entries(step.ingredientAmounts).filter(([id]) => !replacementIds.has(id)))
                  : undefined,
                ingredientIds: step.ingredientIds.some((id) => replacementIds.has(id))
                  ? [
                      ...step.ingredientIds.filter((id) => !replacementIds.has(id)),
                      ...alternatives.map((ingredient) => ingredient.id),
                    ]
                  : [...step.ingredientIds],
              }));
          versions.push({
            id: crypto.randomUUID(),
            title: alternative.label || group.title,
            ingredients: versionIngredients,
            steps: versionSteps,
          });
        }
      setRecipeDraft({
        title: raw.title,
        description: raw.description,
        minutes: raw.minutes,
        servings: raw.servings,
        categories: matchImportedCategories(raw.categories, existingCategories),
        prepared: 0,
        ingredients,
        steps,
        versions,
        sourceUrl: result.sourceUrl,
        sourceType: url
          ? undefined
          : importFiles.some((file) => importMimeType(file) === "application/pdf")
            ? "pdf"
            : importFiles.length > 0
              ? "images"
              : "text",
      });
      setSourceRecipeImage(result.sourceImage ?? null);
      switchDraftVersion(null);
      setImportDialog(false);
      setRecipeEditor(true);
      setImportFiles([]);
      setImportText("");
      setImportUrl("");
    } catch (error) {
      if (request === importRequest.current)
        setImportError(error instanceof Error ? error.message : "Import fehlgeschlagen.");
    } finally {
      if (request === importRequest.current) {
        importAbort.current = null;
        setImportBusy(false);
      }
    }
  }

  const dialogs = (
    <>
      <Dialog
        open={importDialog}
        onOpenChange={(open) => {
          if (open) openImportDialog();
          else closeImportDialog();
        }}
      >
        <DialogContent className="import-dialog">
          <DialogHeader>
            <DialogTitle>Rezept hinzufügen</DialogTitle>
            <DialogDescription>
              Link, Text, Fotos oder PDFs erkennen lassen und das Ergebnis vor dem Speichern prüfen. Die Eingabe wird
              dafür an das KI-Modell aus deinen Einstellungen gesendet.
            </DialogDescription>
          </DialogHeader>
          <div className="import-options">
            <button className="import-option" type="button" onClick={() => openRecipeEditor()}>
              <Pencil />
              <strong>Manuell eintragen</strong>
              <span>Ohne KI</span>
            </button>
            <label className="import-option">
              <Camera />
              <strong>Foto aufnehmen</strong>
              <span>Rezeptseite fotografieren</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                multiple
                onChange={(event) => setImportFiles((current) => [...current, ...Array.from(event.target.files ?? [])])}
              />
            </label>
            <label className="import-option">
              <ImagePlus />
              <strong>Aus Galerie wählen</strong>
              <span>Fotos oder Screenshots</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(event) => setImportFiles((current) => [...current, ...Array.from(event.target.files ?? [])])}
              />
            </label>
            <label className="import-option">
              <FileText />
              <strong>PDF wählen</strong>
              <span>Rezept als PDF</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                multiple
                onChange={(event) => setImportFiles((current) => [...current, ...Array.from(event.target.files ?? [])])}
              />
            </label>
          </div>
          <div className="import-input">
            <Label htmlFor="import-recipe-url">Link zur Rezeptseite</Label>
            <Input
              id="import-recipe-url"
              type="url"
              inputMode="url"
              value={importUrl}
              onChange={(event) => setImportUrl(event.target.value)}
              placeholder="https://…"
            />
            <Label htmlFor="import-recipe-text">Rezepttext</Label>
            <textarea
              id="import-recipe-text"
              value={importText}
              onChange={(event) => setImportText(event.target.value)}
              placeholder="Rezepttext einfügen"
              rows={5}
            />
            {importFiles.length > 0 && (
              <div className="import-files">
                <span>
                  {importFiles.length} {importFiles.length === 1 ? "Datei" : "Dateien"} ausgewählt
                </span>
                <button type="button" onClick={() => setImportFiles([])}>
                  Dateien entfernen
                </button>
              </div>
            )}
            {importError && (
              <p className="import-error" role="alert">
                {importError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              onClick={importRecipe}
              disabled={importBusy || (!importText.trim() && !importUrl.trim() && importFiles.length === 0)}
            >
              {importBusy ? "Rezept wird erkannt …" : "Rezept erkennen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={recipeEditor} onOpenChange={setRecipeEditor}>
        <SheetContent className="editor-sheet recipe-editor-sheet" side="right" showCloseButton={false}>
          <SheetHeader className="editor-sheet-header">
            <button className="editor-back" type="button" onClick={() => setRecipeEditor(false)}>
              <ArrowLeft />
              Kochbuch
            </button>
            <SheetTitle>{recipeDraft.id ? "Rezept bearbeiten" : "Rezept anlegen"}</SheetTitle>
            <SheetDescription className="sr-only">Rezeptdaten und Zubereitung bearbeiten.</SheetDescription>
          </SheetHeader>
          <div className="editor-sheet-scroll recipe-editor-scroll">
            <label className="recipe-image-picker">
              {recipeDraft.image ? <img src={recipeDraft.image} alt="Rezeptvorschau" /> : <ImagePlus />}
              <span>{recipeDraft.image ? "Bild ändern" : "Rezeptfoto hinzufügen"}</span>
              <input
                type="file"
                accept="image/*"
                onChange={(event) => {
                  loadRecipeImage(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
            <div className="recipe-image-actions">
              {sourceRecipeImage && (
                <Button type="button" variant="outline" onClick={() => setCropSource(sourceRecipeImage)}>
                  <ImagePlus />
                  Titelbild der Quelle übernehmen
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                disabled
                title="Für KI-Bilder benötigt das Gemini-Projekt einen bezahlten Tarif mit Bildmodell-Zugriff."
              >
                <Sparkles />
                KI-Bild erstellen
              </Button>
            </div>
            <p className="recipe-image-hint">
              KI-Bilder benötigen ein Gemini-Projekt mit aktivierter Abrechnung. Diese Funktion ist noch nicht
              verbunden.
            </p>
            <div className="recipe-editor-grid">
              <div className="field-block wide">
                <Label htmlFor="recipe-title">Name</Label>
                <Input
                  id="recipe-title"
                  value={recipeDraft.title}
                  onChange={(event) => setRecipeDraft((current) => ({ ...current, title: event.target.value }))}
                  placeholder="z. B. Gemüse-Lasagne"
                />
              </div>
              <div className="field-block wide">
                <Label htmlFor="recipe-description">Kurzbeschreibung</Label>
                <textarea
                  id="recipe-description"
                  value={recipeDraft.description}
                  onChange={(event) => setRecipeDraft((current) => ({ ...current, description: event.target.value }))}
                  rows={2}
                  placeholder="Was macht das Rezept besonders?"
                />
              </div>
              <div className="field-block">
                <div className="optional-field-heading">
                  <Label>Dauer</Label>
                  <button
                    type="button"
                    disabled={recipeDraft.minutes === null}
                    aria-label="Dauer entfernen"
                    onClick={() => setRecipeDraft((current) => ({ ...current, minutes: null }))}
                  >
                    <X />
                  </button>
                </div>
                <div className="stepper optional-stepper">
                  <button
                    type="button"
                    disabled={recipeDraft.minutes === null}
                    aria-label="Dauer verringern"
                    onClick={() =>
                      setRecipeDraft((current) => ({
                        ...current,
                        minutes: current.minutes === null ? null : Math.max(1, current.minutes - 5),
                      }))
                    }
                  >
                    <Minus />
                  </button>
                  <strong>{recipeDraft.minutes === null ? "Nicht angegeben" : `${recipeDraft.minutes} Min.`}</strong>
                  <button
                    type="button"
                    aria-label="Dauer erhöhen"
                    onClick={() => setRecipeDraft((current) => ({ ...current, minutes: (current.minutes ?? 0) + 5 }))}
                  >
                    <Plus />
                  </button>
                </div>
              </div>
              <div className="field-block">
                <div className="optional-field-heading">
                  <Label>Portionen</Label>
                  <button
                    type="button"
                    disabled={recipeDraft.servings === null}
                    aria-label="Portionen entfernen"
                    onClick={() => setRecipeDraft((current) => ({ ...current, servings: null }))}
                  >
                    <X />
                  </button>
                </div>
                <div className="stepper optional-stepper">
                  <button
                    type="button"
                    disabled={recipeDraft.servings === null}
                    aria-label="Portionen verringern"
                    onClick={() =>
                      setRecipeDraft((current) => ({
                        ...current,
                        servings: current.servings === null ? null : Math.max(1, current.servings - 1),
                      }))
                    }
                  >
                    <Minus />
                  </button>
                  <strong>{recipeDraft.servings ?? "Nicht angegeben"}</strong>
                  <button
                    type="button"
                    aria-label="Portionen erhöhen"
                    onClick={() => setRecipeDraft((current) => ({ ...current, servings: (current.servings ?? 0) + 1 }))}
                  >
                    <Plus />
                  </button>
                </div>
              </div>
              <div className="field-block">
                <Label>Bereits zubereitet</Label>
                <div className="stepper">
                  <button
                    type="button"
                    aria-label="Zubereitungen verringern"
                    onClick={() =>
                      setRecipeDraft((current) => ({ ...current, prepared: Math.max(0, current.prepared - 1) }))
                    }
                  >
                    <Minus />
                  </button>
                  <strong>{recipeDraft.prepared}×</strong>
                  <button
                    type="button"
                    aria-label="Zubereitungen erhöhen"
                    onClick={() => setRecipeDraft((current) => ({ ...current, prepared: current.prepared + 1 }))}
                  >
                    <Plus />
                  </button>
                </div>
              </div>
            </div>
            <div className="field-block">
              <Label>Kategorien</Label>
              <div className="category-picker">
                {Array.from(new Set([...libraryCategories, ...recipeDraft.categories])).map((entry) => (
                  <button
                    type="button"
                    className={recipeDraft.categories.includes(entry) ? "touch-chip active" : "touch-chip"}
                    onClick={() =>
                      setRecipeDraft((current) => ({
                        ...current,
                        categories: current.categories.includes(entry)
                          ? current.categories.filter((item) => item !== entry)
                          : [...current.categories, entry],
                      }))
                    }
                    key={entry}
                  >
                    {entry}
                  </button>
                ))}
              </div>
              <div className="category-entry">
                <Input
                  value={newCategory}
                  onChange={(event) => setNewCategory(event.target.value)}
                  placeholder="Neue Kategorie"
                  maxLength={60}
                />
                <Button variant="outline" onClick={addDraftCategory} disabled={!cleanRecipeCategory(newCategory)}>
                  <Plus />
                  Anlegen
                </Button>
              </div>
            </div>
            <details
              className="recipe-version-editor editor-section"
              open={editorSections.versions}
              onToggle={(event) => {
                const open = event.currentTarget.open;
                setEditorSections((current) => ({ ...current, versions: open }));
              }}
            >
              <summary className="section-title">
                <h3>Rezeptversionen{activeDraftVersion ? ` · ${activeDraftVersion.title}` : ""}</h3>
                <span>{recipeDraft.versions.length + 1}</span>
              </summary>
              <div className="recipe-version-tabs">
                <button
                  type="button"
                  className={!editingVersionId ? "active" : ""}
                  onClick={() => switchDraftVersion(null)}
                >
                  Grundrezept
                </button>
                {recipeDraft.versions.map((version) => (
                  <button
                    type="button"
                    className={editingVersionId === version.id ? "active" : ""}
                    onClick={() => switchDraftVersion(version.id)}
                    key={version.id}
                  >
                    {version.title}
                  </button>
                ))}
                <button type="button" onClick={addDraftVersion}>
                  <Plus />
                  Variante
                </button>
              </div>
              {activeDraftVersion && (
                <div className="recipe-version-name">
                  <div className="field-block">
                    <Label htmlFor="recipe-version-title">Name der Variante</Label>
                    <Input
                      id="recipe-version-title"
                      value={activeDraftVersion.title}
                      onChange={(event) =>
                        setRecipeDraft((current) => ({
                          ...current,
                          versions: current.versions.map((version) =>
                            version.id === activeDraftVersion.id ? { ...version, title: event.target.value } : version,
                          ),
                        }))
                      }
                      placeholder="z. B. Mit Sahne"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setRecipeDraft((current) => ({
                        ...current,
                        versions: current.versions.filter((version) => version.id !== activeDraftVersion.id),
                      }));
                      switchDraftVersion(null);
                    }}
                  >
                    <Trash2 />
                    Variante löschen
                  </Button>
                </div>
              )}
            </details>
            <details
              className="draft-ingredients editor-section"
              open={editorSections.ingredients}
              onToggle={(event) => {
                const open = event.currentTarget.open;
                setEditorSections((current) => ({ ...current, ingredients: open }));
              }}
            >
              <summary className="section-title">
                <h3>Zutaten</h3>
                <span>{draftIngredients.length}</span>
              </summary>
              <div className="editor-section-content">
                {draftIngredients.map((ingredient) => (
                  <div
                    className={`draft-ingredient ${editingIngredientId === ingredient.id ? "draft-ingredient--editing" : ""}`}
                    key={ingredient.id}
                  >
                    <ProductGlyph name={ingredient.name} quiet />
                    <span>
                      <strong>{ingredient.name}</strong>
                      <small>
                        {ingredient.detail}
                        {ingredient.optional ? " · optional" : ""}
                        {ingredient.pantry ? " · immer da" : ""}
                      </small>
                    </span>
                    <button
                      type="button"
                      onClick={() => editDraftIngredient(ingredient)}
                      aria-label={`${ingredient.name} bearbeiten`}
                    >
                      <Pencil />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingIngredientId === ingredient.id) resetIngredientEntry();
                        updateDraftContent((ingredients, steps) => ({
                          ingredients: ingredients.filter((item) => item.id !== ingredient.id),
                          steps: steps.map((step) => ({
                            ...step,
                            ingredientIds: step.ingredientIds.filter((id) => id !== ingredient.id),
                          })),
                        }));
                      }}
                      aria-label={`${ingredient.name} entfernen`}
                    >
                      <X />
                    </button>
                  </div>
                ))}
                <div className="ingredient-entry" id="recipe-ingredient-entry">
                  <Input
                    className="ingredient-name-input"
                    aria-label="Zutat"
                    value={ingredientName}
                    onChange={(event) => {
                      setIngredientName(event.target.value);
                      setIngredientPantry(null);
                    }}
                    placeholder="Zutat"
                  />
                  <div className="field-block">
                    <Label htmlFor="ingredient-amount">Menge</Label>
                    <Input
                      id="ingredient-amount"
                      type="text"
                      inputMode="decimal"
                      value={ingredientAmount}
                      onChange={(event) => setIngredientAmount(event.target.value)}
                      placeholder="z. B. 250"
                      aria-invalid={Boolean(ingredientAmount.trim() && parsePositiveAmount(ingredientAmount) === null)}
                    />
                  </div>
                  <div className="field-block">
                    <Label>Einheit</Label>
                    <div className="unit-picker ingredient-unit-picker">
                      {selectableShoppingUnits(ingredientUnit).map((unit) => (
                        <button
                          type="button"
                          className={ingredientUnit === unit ? "active" : ""}
                          onClick={() => {
                            setIngredientUnit(unit);
                            if (!ingredientAmount.trim() && (unit === "Bund" || unit === "Sack"))
                              setIngredientAmount("1");
                          }}
                          key={unit}
                        >
                          {unit}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Input
                    className="ingredient-detail-input"
                    aria-label="Typ oder weitere Angabe"
                    value={ingredientDetail}
                    onChange={(event) => setIngredientDetail(event.target.value)}
                    placeholder="Typ / weitere Angabe, z. B. festkochend"
                  />
                  <div className="ingredient-flags">
                    <label>
                      <Checkbox
                        checked={ingredientOptional}
                        onCheckedChange={(checked) => setIngredientOptional(Boolean(checked))}
                      />
                      Optional
                    </label>
                    <label>
                      <Checkbox
                        checked={ingredientPantry}
                        onCheckedChange={(checked) => setIngredientPantry(Boolean(checked))}
                      />
                      Immer da
                    </label>
                  </div>
                  <div className="ingredient-entry-actions">
                    {editingIngredientId && (
                      <Button variant="ghost" onClick={resetIngredientEntry}>
                        Abbrechen
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={addDraftIngredient}
                      disabled={
                        !ingredientName.trim() ||
                        Boolean(ingredientAmount.trim() && parsePositiveAmount(ingredientAmount) === null)
                      }
                    >
                      {editingIngredientId ? <Check /> : <Plus />}
                      {editingIngredientId ? "Änderung übernehmen" : "Zutat hinzufügen"}
                    </Button>
                  </div>
                </div>
              </div>
            </details>
            <details
              className="draft-steps editor-section"
              open={editorSections.steps}
              onToggle={(event) => {
                const open = event.currentTarget.open;
                setEditorSections((current) => ({ ...current, steps: open }));
              }}
            >
              <summary className="section-title">
                <h3>Zubereitung</h3>
                <span>{draftSteps.length} Schritte</span>
              </summary>
              <div className="editor-section-content">
                {draftSteps.map((step, index) => (
                  <div className="draft-step" key={step.id}>
                    <strong>{index + 1}</strong>
                    <div className="draft-step-body">
                      <textarea
                        aria-label={`Anweisung für Schritt ${index + 1}`}
                        value={step.text}
                        onChange={(event) =>
                          updateDraftContent((ingredients, steps) => ({
                            ingredients,
                            steps: steps.map((entry) =>
                              entry.id === step.id ? { ...entry, text: event.target.value } : entry,
                            ),
                          }))
                        }
                        rows={2}
                      />
                      <span className="step-field-label">Eingaben</span>
                      <div className="step-ingredients">
                        {draftIngredients.map((ingredient) => (
                          <button
                            type="button"
                            key={ingredient.id}
                            className={step.ingredientIds.includes(ingredient.id) ? "touch-chip active" : "touch-chip"}
                            onClick={() =>
                              updateDraftContent((ingredients, steps) => ({
                                ingredients,
                                steps: steps.map((entry) =>
                                  entry.id === step.id
                                    ? {
                                        ...entry,
                                        ingredientIds: entry.ingredientIds.includes(ingredient.id)
                                          ? entry.ingredientIds.filter((id) => id !== ingredient.id)
                                          : [...entry.ingredientIds, ingredient.id],
                                      }
                                    : entry,
                                ),
                              }))
                            }
                          >
                            {ingredient.name}
                          </button>
                        ))}
                        {draftSteps
                          .slice(0, index)
                          .filter((previous) => previous.output?.trim())
                          .map((previous) => (
                            <button
                              type="button"
                              key={previous.id}
                              className={
                                (step.inputStepIds ?? []).includes(previous.id)
                                  ? "touch-chip active step-result-chip"
                                  : "touch-chip step-result-chip"
                              }
                              onClick={() =>
                                updateDraftContent((ingredients, steps) => ({
                                  ingredients,
                                  steps: steps.map((entry) =>
                                    entry.id === step.id
                                      ? {
                                          ...entry,
                                          inputStepIds: (entry.inputStepIds ?? []).includes(previous.id)
                                            ? (entry.inputStepIds ?? []).filter((id) => id !== previous.id)
                                            : [...(entry.inputStepIds ?? []), previous.id],
                                        }
                                      : entry,
                                  ),
                                }))
                              }
                            >
                              {previous.output}
                            </button>
                          ))}
                      </div>
                      <div className="step-amount-fields">
                        {draftIngredients
                          .filter((ingredient) => step.ingredientIds.includes(ingredient.id))
                          .map((ingredient) => (
                            <label key={ingredient.id}>
                              {ingredient.name}
                              <Input
                                aria-label={`Menge für ${ingredient.name} in Schritt ${index + 1}`}
                                value={step.ingredientAmounts?.[ingredient.id] ?? ""}
                                placeholder="Teilmenge, z. B. 50 g"
                                onChange={(event) =>
                                  updateDraftContent((ingredients, steps) => ({
                                    ingredients,
                                    steps: steps.map((entry) =>
                                      entry.id === step.id
                                        ? {
                                            ...entry,
                                            ingredientAmounts: {
                                              ...entry.ingredientAmounts,
                                              [ingredient.id]: event.target.value,
                                            },
                                          }
                                        : entry,
                                    ),
                                  }))
                                }
                              />
                            </label>
                          ))}
                      </div>
                      <Label className="step-field-label" htmlFor={`step-output-${step.id}`}>
                        Ergebnis dieses Schritts
                      </Label>
                      <Input
                        id={`step-output-${step.id}`}
                        value={step.output ?? ""}
                        onChange={(event) =>
                          updateDraftContent((ingredients, steps) => ({
                            ingredients,
                            steps: normalizeStepLinks(
                              steps.map((entry) =>
                                entry.id === step.id ? { ...entry, output: event.target.value } : entry,
                              ),
                            ),
                          }))
                        }
                        placeholder="z. B. Teig"
                        maxLength={100}
                      />
                    </div>
                    <div className="draft-step-actions">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => moveDraftStep(index, -1)}
                        aria-label={`Schritt ${index + 1} nach oben`}
                      >
                        <ArrowLeft />
                      </button>
                      <button
                        type="button"
                        disabled={index === draftSteps.length - 1}
                        onClick={() => moveDraftStep(index, 1)}
                        aria-label={`Schritt ${index + 1} nach unten`}
                      >
                        <ArrowRight />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraftContent((ingredients, steps) => ({
                            ingredients,
                            steps: normalizeStepLinks(steps.filter((entry) => entry.id !== step.id)),
                          }))
                        }
                        aria-label={`Schritt ${index + 1} löschen`}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="new-step">
                  <Label htmlFor="new-step-text">Neuer Schritt</Label>
                  <textarea
                    id="new-step-text"
                    value={stepText}
                    onChange={(event) => setStepText(event.target.value)}
                    rows={2}
                    placeholder="Was passiert als Nächstes?"
                  />
                  <span className="step-field-label">Eingaben</span>
                  <div className="step-ingredients">
                    {draftIngredients.map((ingredient) => (
                      <button
                        type="button"
                        key={ingredient.id}
                        className={stepIngredientIds.includes(ingredient.id) ? "touch-chip active" : "touch-chip"}
                        onClick={() =>
                          setStepIngredientIds((current) =>
                            current.includes(ingredient.id)
                              ? current.filter((id) => id !== ingredient.id)
                              : [...current, ingredient.id],
                          )
                        }
                      >
                        {ingredient.name}
                      </button>
                    ))}
                    {draftSteps
                      .filter((previous) => previous.output?.trim())
                      .map((previous) => (
                        <button
                          type="button"
                          key={previous.id}
                          className={
                            stepInputStepIds.includes(previous.id)
                              ? "touch-chip active step-result-chip"
                              : "touch-chip step-result-chip"
                          }
                          onClick={() =>
                            setStepInputStepIds((current) =>
                              current.includes(previous.id)
                                ? current.filter((id) => id !== previous.id)
                                : [...current, previous.id],
                            )
                          }
                        >
                          {previous.output}
                        </button>
                      ))}
                  </div>
                  <Label htmlFor="new-step-output">Ergebnis dieses Schritts</Label>
                  <Input
                    id="new-step-output"
                    value={stepOutput}
                    onChange={(event) => setStepOutput(event.target.value)}
                    placeholder="z. B. Teig"
                    maxLength={100}
                  />
                  <Button variant="outline" onClick={addDraftStep} disabled={!stepText.trim()}>
                    <Plus />
                    Schritt hinzufügen
                  </Button>
                </div>
              </div>
            </details>
          </div>
          <SheetFooter className="editor-sheet-footer item-dialog-footer">
            {recipeDraft.id && (
              <Button className="delete-button" variant="outline" onClick={() => setDeleteRecipeDialog(true)}>
                <Trash2 />
                Rezept löschen
              </Button>
            )}
            <Button
              onClick={saveRecipe}
              disabled={
                !recipeDraft.title.trim() ||
                Boolean(
                  editingIngredientId &&
                    (!ingredientName.trim() ||
                      (ingredientAmount.trim() && parsePositiveAmount(ingredientAmount) === null)),
                )
              }
            >
              {recipeDraft.id ? "Rezept speichern" : "Rezept anlegen"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      {cropSource && (
        <RecipeImageCrop
          source={cropSource}
          onCancel={() => setCropSource(null)}
          onApply={(image) => {
            setRecipeDraft((current) => ({ ...current, image }));
            setCropSource(null);
          }}
        />
      )}
      <AlertDialog open={deleteRecipeDialog} onOpenChange={setDeleteRecipeDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rezept löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              „{recipeDraft.title}“ wird aus deinem Kochbuch entfernt. Das kann nicht rückgängig gemacht werden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={deleteRecipe}>
              Rezept löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  function removeDraftCategory(name: string) {
    setRecipeDraft((current) => ({ ...current, categories: removeRecipeCategory(current.categories, name) }));
  }

  return { dialogs, openImportDialog, closeImportDialog, openRecipeEditor, removeDraftCategory };
}
