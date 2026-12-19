import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Clock3, ListFilter, Pencil, Plus, Trash2 } from "lucide-react";
import { getProductIcon, productIconCatalog, productIconGroups, type ProductIcon } from "@/lib/product-icon";
import { groupRecentPurchases } from "@/lib/shopping-recent";
import { frequentPurchases } from "@/lib/shopping-frequent";
import {
  parsePositiveAmount,
  parseRecipeQuantity,
  selectableShoppingUnits,
  type ShoppingUnit,
} from "@/lib/recipe-quantity";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useHouseholdNotices } from "@/lib/use-household-notices";
import type { CommentAuthor } from "@/lib/household-identity";
import { Shelf } from "@/features/shared/shelf";
import type { ActionToast } from "@/features/shared/action-toast";
import type { DetailRefresh } from "@/features/shared/use-detail-refresh";
import { Rediscover } from "./rediscover";
import { productKey, sortShopping, type ShoppingItem } from "./model";
import { ProductGlyph, ProductIconGlyph } from "./product-glyph";
import { SuggestionRow } from "./shopping-rows";
import { ShoppingNameField } from "./shopping-name-field";
import { OpenShoppingList, type ShoppingDropTarget } from "./open-shopping-list";
import type { useShoppingState } from "./use-shopping-state";

type SuggestionTarget = {
  kind: "recent" | "recipeRecent" | "pantry" | "history" | "frequent";
  id: number | string;
  item: ShoppingItem;
};

export function useShoppingFeature(
  state: ReturnType<typeof useShoppingState>,
  {
    query,
    commentAuthor,
    reminderNow,
    detailRefresh,
    toast,
    notices,
  }: {
    query: string;
    commentAuthor: CommentAuthor | null;
    reminderNow: number;
    detailRefresh: DetailRefresh;
    toast: ActionToast;
    notices: ReturnType<typeof useHouseholdNotices>;
  },
) {
  const {
    items,
    setItems,
    recent,
    setRecent,
    recipeRecent,
    setRecipeRecent,
    pantry,
    setPantry,
    purchaseHistory,
    setPurchaseHistory,
  } = state.data;
  const { openShelves, setOpenShelves, sortMode, setSortMode } = state.preferences;
  const { pantryDialog, setPantryDialog, itemDialog, setItemDialog, iconDialog, setIconDialog } = state.navigation;
  const [pantryName, setPantryName] = useState("");

  const lastPurchaseId = useRef<string | null>(null);
  const lastCompletedShelfId = useRef<number | null>(null);

  const [iconCategory, setIconCategory] = useState<(typeof productIconGroups)[number] | "Alle">("Alle");
  const [itemIconOverride, setItemIconOverride] = useState<ProductIcon | null>(null);
  const [iconSelectionChanged, setIconSelectionChanged] = useState(false);
  const [iconTargetName, setIconTargetName] = useState<string | null>(null);

  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [editingSuggestion, setEditingSuggestion] = useState<SuggestionTarget | null>(null);

  const [recipeItemEdit, setRecipeItemEdit] = useState<{
    pending?: ShoppingItem;
    save: (item: ShoppingItem) => void;
  } | null>(null);
  const editingRecipeIngredient = Boolean(recipeItemEdit);

  const addingItem = editingItemId === null && !editingSuggestion && !editingRecipeIngredient;
  const [name, setName] = useState("");
  const [itemAmount, setItemAmount] = useState("1");
  const [itemUnit, setItemUnit] = useState<ShoppingUnit>("Stk");
  const [itemType, setItemType] = useState("");
  const [itemNote, setItemNote] = useState("");
  const [itemPantryOverride, setItemPantryOverride] = useState<boolean | null>(null);

  const { clearUndo, showUndo, showNotice } = toast;

  const productIcons = Object.fromEntries(
    recent.filter((item) => item.iconPreference).map((item) => [productKey(item.name), item.iconOverride ?? "auto"]),
  ) as Record<string, ProductIcon | "auto">;

  const recentSuggestions = [...recent, ...recipeRecent].filter(
    (item) => item.frequentTemplateId === undefined && item.frequentKey === undefined && !item.iconPreference,
  );
  const frequent = useMemo(() => frequentPurchases(purchaseHistory), [purchaseHistory]);
  const recentGroups = groupRecentPurchases(recentSuggestions, reminderNow);
  const knownNames = useMemo(() => [
    ...items.map((item) => item.name),
    ...recent.filter((item) => !item.iconPreference).map((item) => item.name),
    ...recipeRecent.map((item) => item.name),
    ...pantry.map((item) => item.name),
    ...purchaseHistory.map(({ item }) => item.name),
  ], [items, recent, recipeRecent, pantry, purchaseHistory]);

  const sortedItems = useMemo(() => sortShopping(items, sortMode), [items, sortMode]);
  function reorderShoppingItem(itemId: number, target: ShoppingDropTarget) {
    setItems((current) => {
      const visualOrder = [...sortShopping(current, sortMode)];
      const dragged = visualOrder.find((item) => item.id === itemId);
      if (!dragged) return current;
      const remaining = visualOrder.filter((item) => item.id !== itemId);
      const targetIndex =
        target.itemId === null ? remaining.length : remaining.findIndex((item) => item.id === target.itemId);
      const insertAt =
        target.itemId === null || targetIndex < 0
          ? remaining.length
          : targetIndex + (target.position === "after" ? 1 : 0);
      remaining.splice(insertAt, 0, dragged);
      return remaining;
    });
    setSortMode("custom");
  }
  function completeItem(item: ShoppingItem) {
    const historyId = crypto.randomUUID();
    const purchasedAt = Date.now();
    const shelfId = purchasedAt + Math.random();
    lastPurchaseId.current = historyId;
    lastCompletedShelfId.current = shelfId;
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    setRecent((current) => [{ ...item, id: shelfId, lastPurchasedAt: purchasedAt }, ...current]);
    setPurchaseHistory((current) => [
      ...current,
      { id: historyId, item, checkedAt: purchasedAt, actor: commentAuthor ?? undefined },
    ]);
    showUndo({ kind: "purchase", item });
  }
  function undoComplete(item: ShoppingItem) {
    const historyId = lastPurchaseId.current;
    const shelfId = lastCompletedShelfId.current;
    setPurchaseHistory((current) => current.filter((record) => record.id !== historyId));
    lastPurchaseId.current = null;
    setRecipeRecent((current) => current.filter((entry) => entry.id !== shelfId));
    setRecent((current) => current.filter((entry) => entry.id !== shelfId));
    lastCompletedShelfId.current = null;
    setItems((current) => [item, ...current]);
    clearUndo("purchase");
  }

  function addSuggestion(item: ShoppingItem) {
    const product = { ...item };
    delete product.frequentTemplateId;
    delete product.frequentKey;
    delete product.source;
    delete product.lastPurchasedAt;
    const now = Date.now();
    setItems((current) => [
      ...current,
      {
        ...product,
        id: now,
        addedAt: now,
        createdBy: commentAuthor ?? undefined,
        icon: item.iconOverride ?? getProductIcon(item.name),
      },
    ]);
    showNotice(`${item.name} hinzugefügt`);
  }
  function moveRecentToList(item: ShoppingItem) {
    setRecipeRecent((current) => current.filter((entry) => entry.id !== item.id));
    setRecent((current) => current.filter((entry) => entry.id !== item.id));
    const now = Date.now();
    setItems((current) => [
      ...current,
      {
        ...item,
        source: undefined,
        lastPurchasedAt: undefined,
        id: now,
        addedAt: now,
        createdBy: commentAuthor ?? undefined,
        icon: item.iconOverride ?? getProductIcon(item.name),
      },
    ]);
    showNotice(`${item.name} zurück auf der Liste`);
  }
  function openItemEditor(item?: ShoppingItem) {
    setRecipeItemEdit(null);
    setEditingSuggestion(null);
    setItemPantryOverride(null);
    const legacy = item?.detail ?? "";
    const parsed = parseRecipeQuantity(legacy);
    const legacyAmount = item?.amount ?? item?.weight ?? item?.count ?? parsed.amount;
    setEditingItemId(item?.id ?? null);
    setName(item?.name ?? "");
    setItemAmount(legacyAmount !== undefined ? String(legacyAmount).replace(".", ",") : item?.source ? "" : "1");
    setItemUnit(item?.unit ?? parsed.unit ?? "Stk");
    setItemType(item?.productType ?? (parsed.amount ? parsed.remainder : ""));
    setItemNote(item?.note ?? (!parsed.amount ? parsed.remainder : ""));
    const preferred = item ? productIcons[productKey(item.name)] : undefined;
    setItemIconOverride(preferred === "auto" ? null : (preferred ?? item?.iconOverride ?? null));
    setIconSelectionChanged(false);
    setIconTargetName(null);
    setIconDialog(false);
    setItemDialog(true);
  }

  function openFreshItemEditor(item: ShoppingItem) {
    return detailRefresh.check((latest) => {
      const fresh = latest ? (latest.items as ShoppingItem[]).find((entry) => entry.id === item.id) : item;
      if (!fresh) {
        showNotice("Dieser Posten wurde auf einem anderen Gerät entfernt.");
        return;
      }
      openItemEditor(fresh);
    });
  }

  function openSuggestionEditor(target: SuggestionTarget) {
    openItemEditor(target.item);
    setEditingSuggestion(target);
  }

  function openRecipeItemEditor(
    item: ShoppingItem,
    pending: ShoppingItem | undefined,
    save: (item: ShoppingItem) => void,
  ) {
    openItemEditor(item);
    setRecipeItemEdit({ pending, save });
  }

  function rememberProductIcon(name: string, icon: ProductIcon | null) {
    const key = productKey(name);
    if (!key) return;
    setRecent((current) => {
      const existing = current.find((item) => item.iconPreference && productKey(item.name) === key);
      const preference: ShoppingItem = {
        id: existing?.id ?? Date.now() + Math.random(),
        name: key,
        icon: icon ?? getProductIcon(name),
        iconOverride: icon ?? undefined,
        iconPreference: true,
      };
      return existing ? current.map((item) => (item.id === existing.id ? preference : item)) : [...current, preference];
    });
  }
  function openRecipeProductIcon(name: string) {
    setIconTargetName(name);
    setIconCategory("Alle");
    const preferred = productIcons[productKey(name)];
    setItemIconOverride(preferred && preferred !== "auto" ? preferred : null);
    setIconDialog(true);
  }
  function selectProductIcon(icon: ProductIcon | null) {
    if (iconTargetName) {
      rememberProductIcon(iconTargetName, icon);
      setIconTargetName(null);
    } else {
      setItemIconOverride(icon);
      setIconSelectionChanged(true);
    }
    setIconDialog(false);
  }
  function saveItem() {
    if (!name.trim() || (itemAmount.trim() && parsePositiveAmount(itemAmount) === null)) return;
    if (iconSelectionChanged) rememberProductIcon(name, itemIconOverride);
    const previous = editingSuggestion?.item ?? items.find((item) => item.id === editingItemId);
    const recipeItem = recipeItemEdit?.pending;
    const next: ShoppingItem = {
      id: editingRecipeIngredient ? (recipeItem?.id ?? 0) : (editingItemId ?? Date.now()),
      addedAt: editingItemId === null && !editingRecipeIngredient ? Date.now() : previous?.addedAt,
      createdBy:
        editingItemId === null && !editingRecipeIngredient ? (commentAuthor ?? undefined) : previous?.createdBy,
      lastPurchasedAt: editingSuggestion ? previous?.lastPurchasedAt : undefined,
      name: name.trim(),
      amount: parsePositiveAmount(itemAmount) ?? undefined,
      unit: itemUnit,
      productType: itemType.trim() || undefined,
      note: itemNote.trim() || undefined,
      icon: itemIconOverride ?? getProductIcon(name),
      iconOverride: itemIconOverride ?? undefined,
      source: recipeItem?.source ?? previous?.source,
    };
    if (recipeItemEdit) {
      recipeItemEdit.save(next);
      setItemDialog(false);
      return;
    }
    if (editingSuggestion?.kind === "pantry") {
      setPantry((current) =>
        itemPantryOverride === false
          ? current.filter((entry) => entry.id !== editingSuggestion.id)
          : current.map((entry) => (entry.id === editingSuggestion.id ? { ...next, id: entry.id } : entry)),
      );
      setItemDialog(false);
      showNotice("Änderungen gespeichert");
      return;
    }
    const pantryId = Date.now() + Math.random();
    if (itemPantryOverride !== null)
      setPantry((current) => {
        const matching = current.some((entry) => productKey(entry.name) === productKey(next.name));
        if (itemPantryOverride && !matching)
          return [...current, { id: pantryId, name: next.name, icon: next.icon, iconOverride: next.iconOverride }];
        if (!itemPantryOverride && matching)
          return current.filter((entry) => productKey(entry.name) !== productKey(next.name));
        return current;
      });
    if (editingSuggestion?.kind === "recent")
      setRecent((current) =>
        current.map((item) => (item.id === editingSuggestion.id ? { ...next, id: item.id } : item)),
      );
    else if (editingSuggestion?.kind === "recipeRecent")
      setRecipeRecent((current) =>
        current.map((item) => (item.id === editingSuggestion.id ? { ...next, id: item.id } : item)),
      );
    else if (editingSuggestion?.kind === "history")
      setPurchaseHistory((current) =>
        current.map((record) => (record.id === editingSuggestion.id ? { ...record, item: next } : record)),
      );
    else if (editingSuggestion?.kind === "frequent")
      setRecent((current) => {
        const override = { ...next, frequentKey: String(editingSuggestion.id) };
        return current.some((entry) => entry.frequentKey === override.frequentKey)
          ? current.map((entry) => (entry.frequentKey === override.frequentKey ? { ...override, id: entry.id } : entry))
          : [...current, { ...override, id: pantryId }];
      });
    else
      setItems((current) =>
        editingItemId === null ? [...current, next] : current.map((item) => (item.id === editingItemId ? next : item)),
      );
    setItemDialog(false);
    showNotice(editingItemId === null ? "Posten hinzugefügt" : "Änderungen gespeichert");
  }
  function deleteItem() {
    const item = items.find((entry) => entry.id === editingItemId);
    if (!item) return;
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    setItemDialog(false);
    showUndo({ kind: "item-delete", item });
  }

  function addPantryProduct() {
    const clean = pantryName.trim();
    if (!clean || pantry.some((item) => productKey(item.name) === productKey(clean))) return;
    setPantry((current) => [...current, { id: Date.now(), name: clean, icon: getProductIcon(clean) }]);
    setPantryName("");
  }

  const surface = (
    <div className="content-grid">
      <section className="shopping-column" aria-labelledby="shopping-title">
        <div className="page-heading">
          <div>
            <p className="eyebrow">Gemeinsame Liste</p>
            <h1 id="shopping-title">Einkaufsliste</h1>
            <p>{items.length} offene Posten</p>
          </div>
          <Button
            variant="outline"
            className="sort-button"
            title={`Sortierung: ${sortMode === "alphabetical" ? "alphabetisch" : sortMode === "chronological" ? "chronologisch" : "eigene Reihenfolge"}`}
            aria-label={`Sortierung: ${sortMode === "alphabetical" ? "alphabetisch" : sortMode === "chronological" ? "chronologisch" : "eigene Reihenfolge"}. Tippen zum Ändern.`}
            onClick={() =>
              setSortMode((current) =>
                current === "custom" ? "chronological" : current === "chronological" ? "alphabetical" : "custom",
              )
            }
          >
            {sortMode === "alphabetical" ? (
              <span>A–Z</span>
            ) : sortMode === "chronological" ? (
              <Clock3 />
            ) : (
              <ListFilter />
            )}
          </Button>
        </div>
        <OpenShoppingList
          sortedItems={sortedItems}
          query={query}
          newItems={notices.state.newItems}
          actions={{
            complete: (item) => {
              notices.acknowledgeItem(item.id);
              completeItem(item);
            },
            edit: (item) => {
              notices.acknowledgeItem(item.id);
              void openFreshItemEditor(item);
            },
            reorder: reorderShoppingItem,
            showNotice,
          }}
        />
        <div className="shelves" aria-label="Produktauswahl">
          <Shelf
            title="Zuletzt verwendet"
            count={recentSuggestions.length}
            open={openShelves.recent}
            onOpenChange={(open) => setOpenShelves((current) => ({ ...current, recent: open }))}
          >
            {recentGroups.map((group) => (
              <section className="recent-date-group" aria-label={group.label} key={group.label}>
                <h3>{group.label}</h3>
                <div className="suggestion-grid">
                  {group.items.map((item) => (
                    <SuggestionRow
                      item={item}
                      onAdd={moveRecentToList}
                      onEdit={() =>
                        openSuggestionEditor({
                          kind: recipeRecent.includes(item) ? "recipeRecent" : "recent",
                          id: item.id,
                          item,
                        })
                      }
                      key={item.id}
                    />
                  ))}
                </div>
              </section>
            ))}
          </Shelf>
          <Shelf
            title="Häufig verwendet"
            count={frequent.length}
            open={openShelves.frequent}
            onOpenChange={(open) => setOpenShelves((current) => ({ ...current, frequent: open }))}
          >
            <div className="suggestion-grid">
              {frequent.length === 0 && (
                <p className="rediscover-empty">Hier erscheinen Artikel, die mindestens zweimal abgehakt wurden.</p>
              )}
              {frequent.map((group) => {
                const item = recent.find((entry) => entry.frequentKey === group.key) ?? group.item;
                return (
                  <SuggestionRow
                    item={item}
                    onAdd={addSuggestion}
                    onEdit={() => openSuggestionEditor({ kind: "frequent", id: group.key, item })}
                    key={group.key}
                  />
                );
              })}
            </div>
          </Shelf>
          <Shelf
            title="Immer da"
            count={pantry.length}
            open={openShelves.pantry}
            onOpenChange={(open) => setOpenShelves((current) => ({ ...current, pantry: open }))}
          >
            <div className="pantry-manage">
              <Button type="button" variant="outline" onClick={() => setPantryDialog(true)}>
                <Pencil />
                Liste bearbeiten
              </Button>
            </div>
            <div className="suggestion-grid">
              {pantry.map((item) => (
                <SuggestionRow
                  item={item}
                  onAdd={addSuggestion}
                  onEdit={() => openSuggestionEditor({ kind: "pantry", id: item.id, item })}
                  key={item.id}
                />
              ))}
            </div>
          </Shelf>
        </div>
      </section>
      <Rediscover
        items={items}
        purchaseHistory={purchaseHistory}
        now={reminderNow}
        addSuggestion={addSuggestion}
        edit={(record) => openSuggestionEditor({ kind: "history", id: record.id, item: record.item })}
      />
    </div>
  );

  const dialogs = (
    <>
      <Sheet open={itemDialog} onOpenChange={setItemDialog}>
        <SheetContent
          className={`editor-sheet item-editor-sheet ${editingRecipeIngredient ? "recipe-item-editor-sheet" : ""}`}
          side="right"
          showCloseButton={false}
        >
          <SheetHeader className="editor-sheet-header">
            <button className="editor-back" type="button" onClick={() => setItemDialog(false)}>
              <ArrowLeft />
              {editingRecipeIngredient ? "Zutaten einkaufen" : "Einkaufszettel"}
            </button>
            <SheetTitle>
              {editingRecipeIngredient
                ? "Zutat anpassen"
                : editingItemId === null
                  ? "Neuer Einkaufsposten"
                  : "Posten bearbeiten"}
            </SheetTitle>
            <SheetDescription className="sr-only">
              Menge, Einheit und weitere Angaben des Einkaufspostens bearbeiten.
            </SheetDescription>
          </SheetHeader>
          <div className="editor-sheet-scroll">
            <div className="touch-form">
              <div className="field-block product-name-field">
                <Label htmlFor="item-name">Produkt</Label>
                <ShoppingNameField
                  name={name}
                  knownNames={knownNames}
                  onNameChange={(value) => {
                    setName(value);
                    setItemPantryOverride(null);
                  }}
                  onAdd={addingItem ? saveItem : undefined}
                  icon={
                    <button
                      className="product-icon-trigger"
                      type="button"
                      onClick={() => {
                        setIconCategory("Alle");
                        setIconDialog(true);
                      }}
                      aria-label="Produktsymbol auswählen"
                    >
                      <ProductGlyph name={name} iconOverride={itemIconOverride} />
                      <Pencil aria-hidden="true" />
                    </button>
                  }
                  addButton={addingItem && (
                    <button
                      className="product-name-add"
                      type="button"
                      aria-label="Artikel hinzufügen"
                      title="Artikel hinzufügen"
                      onClick={saveItem}
                      disabled={!name.trim() || Boolean(itemAmount.trim() && parsePositiveAmount(itemAmount) === null)}
                    >
                      <Plus aria-hidden="true" />
                    </button>
                  )}
                />
              </div>
              <div className="field-block">
                <Label htmlFor="item-amount">Menge</Label>
                <div className="quantity-picker">
                  {[1, 2, 6, 10, 50, 100, 250, 500].map((value) => (
                    <button
                      className={
                        parsePositiveAmount(itemAmount) === value ? "quantity-button active" : "quantity-button"
                      }
                      type="button"
                      onClick={() => setItemAmount(String(value))}
                      key={value}
                    >
                      {value}
                    </button>
                  ))}
                </div>
                <Input
                  id="item-amount"
                  type="text"
                  inputMode="decimal"
                  value={itemAmount}
                  onChange={(event) => setItemAmount(event.target.value)}
                  placeholder="Andere Menge"
                  aria-invalid={Boolean(itemAmount.trim() && parsePositiveAmount(itemAmount) === null)}
                />
              </div>
              <div className="field-block">
                <Label>Einheit</Label>
                <div className="unit-picker">
                  {selectableShoppingUnits(itemUnit).map((unit) => (
                    <button
                      type="button"
                      className={itemUnit === unit ? "active" : ""}
                      onClick={() => setItemUnit(unit)}
                      key={unit}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field-block">
                <Label>Typ</Label>
                <div className="preset-row food-types">
                  {[
                    "Bio",
                    "Regional",
                    "Lose",
                    "Frisch",
                    "TK",
                    "Reif",
                    "Vollkorn",
                    "Fettarm",
                    "Laktosefrei",
                    "Glutenfrei",
                    "Vegan",
                    "Vegetarisch",
                    "Festkochend",
                    "Mild",
                    "Scharf",
                    "Sensitiv",
                  ].map((type) => (
                    <button
                      className={itemType === type ? "touch-chip active" : "touch-chip"}
                      type="button"
                      onClick={() => setItemType(itemType === type ? "" : type)}
                      key={type}
                    >
                      {type}
                    </button>
                  ))}
                </div>
                <Input
                  value={itemType}
                  onChange={(event) => setItemType(event.target.value)}
                  placeholder="oder eigenen Typ eingeben"
                />
              </div>
              {!editingRecipeIngredient && (
                <div className="ingredient-flags">
                  <label>
                    <Checkbox
                      checked={
                        itemPantryOverride ??
                        (editingSuggestion?.kind === "pantry" ||
                          pantry.some((entry) => productKey(entry.name) === productKey(name)))
                      }
                      onCheckedChange={(checked) => setItemPantryOverride(Boolean(checked))}
                      disabled={!name.trim()}
                    />
                    Immer da
                  </label>
                </div>
              )}
              <div className="field-block">
                <Label htmlFor="item-note">Notiz</Label>
                <textarea
                  id="item-note"
                  value={itemNote}
                  onChange={(event) => setItemNote(event.target.value)}
                  placeholder="z. B. am liebsten lose"
                  rows={2}
                />
              </div>
            </div>
          </div>
          <SheetFooter className="editor-sheet-footer item-dialog-footer">
            {editingItemId !== null && !editingRecipeIngredient && !editingSuggestion && (
              <Button className="delete-button" variant="outline" onClick={deleteItem}>
                <Trash2 />
                Löschen
              </Button>
            )}
            <Button
              onClick={saveItem}
              disabled={!name.trim() || Boolean(itemAmount.trim() && parsePositiveAmount(itemAmount) === null)}
            >
              {editingRecipeIngredient ? "Übernehmen" : editingItemId === null ? "Hinzufügen" : "Speichern"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Dialog
        open={iconDialog}
        onOpenChange={(open) => {
          setIconDialog(open);
          if (!open) setIconTargetName(null);
        }}
      >
        <DialogContent className={`product-icon-dialog ${editingRecipeIngredient ? "recipe-item-icon-dialog" : ""}`}>
          <DialogHeader>
            <DialogTitle>Produktsymbol auswählen</DialogTitle>
            <DialogDescription>Das Symbol gilt in Nuzzle für Produkte mit diesem Namen.</DialogDescription>
          </DialogHeader>
          <div className="product-icon-categories" role="group" aria-label="Symbolkategorien">
            {(["Alle", ...productIconGroups] as const).map((group) => (
              <button
                type="button"
                className={iconCategory === group ? "active" : ""}
                aria-pressed={iconCategory === group}
                onClick={() => setIconCategory(group)}
                key={group}
              >
                {group}
              </button>
            ))}
          </div>
          <div className="product-icon-choices">
            <button
              type="button"
              className={`product-icon-option product-icon-option--auto ${itemIconOverride === null ? "active" : ""}`}
              aria-pressed={itemIconOverride === null}
              onClick={() => selectProductIcon(null)}
            >
              <ProductIconGlyph icon={getProductIcon(iconTargetName ?? name)} />
              <span>Automatisch</span>
            </button>
            {productIconGroups
              .filter((group) => iconCategory === "Alle" || iconCategory === group)
              .map((group) => (
                <section className="product-icon-section" key={group}>
                  <h3>{group}</h3>
                  <div className="product-icon-grid">
                    {productIconCatalog
                      .filter((entry) => entry.group === group)
                      .map(({ icon, label }) => (
                        <button
                          type="button"
                          className={`product-icon-option ${itemIconOverride === icon ? "active" : ""}`}
                          aria-pressed={itemIconOverride === icon}
                          onClick={() => selectProductIcon(icon)}
                          key={icon}
                        >
                          <ProductIconGlyph icon={icon} />
                          <span>{label}</span>
                        </button>
                      ))}
                  </div>
                </section>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );

  const pantryEditor = (
    <Dialog open={pantryDialog} onOpenChange={setPantryDialog}>
      <DialogContent className="add-dialog">
        <DialogHeader>
          <DialogTitle>Immer da bearbeiten</DialogTitle>
          <DialogDescription>Diese Produkte werden beim Rezeptimport automatisch markiert.</DialogDescription>
        </DialogHeader>
        <div className="pantry-editor-list">
          {pantry.map((item) => (
            <div className="pantry-editor-item" key={item.id}>
              <ProductGlyph name={item.name} quiet />
              <span>{item.name}</span>
              <button
                type="button"
                onClick={() => setPantry((current) => current.filter((entry) => entry.id !== item.id))}
                aria-label={`${item.name} aus Immer da entfernen`}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
        <div className="pantry-editor-add">
          <Input
            aria-label="Produkt für Immer da"
            value={pantryName}
            onChange={(event) => setPantryName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") addPantryProduct();
            }}
            placeholder="Produktname"
          />
          <Button
            type="button"
            onClick={addPantryProduct}
            disabled={!pantryName.trim() || pantry.some((item) => productKey(item.name) === productKey(pantryName))}
          >
            <Plus />
            Hinzufügen
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );

  function undoDelete(item: ShoppingItem) {
    setItems((current) => [item, ...current]);
    clearUndo("item-delete");
  }

  function addRecipeItems(additions: ShoppingItem[]) {
    setItems((current) => [...current, ...additions]);
  }

  const addButton = (
    <Button className="fab" onClick={() => openItemEditor()}>
      <Plus />
      Posten hinzufügen
    </Button>
  );
  return {
    surface,
    dialogs,
    pantryDialog: pantryEditor,
    addButton,
    productIcons,
    openItemEditor,
    openRecipeItemEditor,
    openRecipeProductIcon,
    addRecipeItems,
    undoComplete,
    undoDelete,
  };
}
