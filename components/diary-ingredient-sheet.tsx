"use client";

import { useState } from "react";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { parsePositiveAmount, shoppingUnits, type ShoppingUnit } from "@/lib/recipe-quantity";
import { diaryIngredientQuantity, type Ingredient } from "@/lib/diary-ingredient";

export const ingredientLabels: Record<string, string> = {
  confirmed: "Bestätigt", suspected: "Vermutet", unclear: "Unklar", rejected: "Nicht enthalten",
};
const quantities = [1, 2, 6, 10, 50, 100, 250, 500];

export function DiaryIngredientSheet({ ingredient, initialQuantity, portion, onClose, onSave, onRemove }: {
  ingredient?: Ingredient;
  initialQuantity?: ReturnType<typeof diaryIngredientQuantity>;
  portion?: boolean;
  onClose: () => void;
  onSave: (ingredient: Ingredient) => void;
  onRemove: () => void;
}) {
  const [initial] = useState(() => initialQuantity ?? diaryIngredientQuantity(ingredient ?? {}));
  const [name, setName] = useState(ingredient?.name ?? "");
  const [amount, setAmount] = useState(initial.amount ?? "");
  const [unit, setUnit] = useState<ShoppingUnit | "">(initial.unit ?? "");
  const [detail, setDetail] = useState(initial.detail ?? "");
  const [estimated, setEstimated] = useState(initial.estimated ?? false);
  const [status, setStatus] = useState(ingredient?.status ?? "confirmed");
  const title = ingredient ? "Zutat bearbeiten" : "Zutat hinzufügen";
  const numericAmount = parsePositiveAmount(amount);
  const invalid = Boolean(amount.trim() && numericAmount === null || unit && !amount.trim());

  function save() {
    if (!name.trim() || invalid) return;
    onSave({ name: name.trim(), status, ...(numericAmount !== null && { amount: amount.trim() }),
      ...(unit && { unit }), ...(detail.trim() && { detail: detail.trim() }), ...(numericAmount !== null && estimated && { estimated }) });
  }

  return <Sheet open onOpenChange={open => { if (!open) onClose(); }}>
    <SheetContent side="right" showCloseButton={false} className="editor-sheet item-editor-sheet diary-ingredient-sheet">
      <SheetHeader className="editor-sheet-header">
        <button className="editor-back" type="button" onClick={onClose}><ArrowLeft />Mahlzeit</button>
        <SheetTitle>{title}</SheetTitle>
        <SheetDescription className="sr-only">Name, Menge, Einheit, Beschreibung und Status der Zutat eingeben.</SheetDescription>
      </SheetHeader>
      <form className="diary-ingredient-form" onSubmit={event => { event.preventDefault(); event.stopPropagation(); save(); }}>
        <div className="editor-sheet-scroll"><div className="touch-form">
          <div className="field-block">
            <Label htmlFor="diary-ingredient-name">Zutat</Label>
            <div className="product-name-entry">
              <Input id="diary-ingredient-name" value={name} onChange={event => setName(event.target.value)} required placeholder="z. B. Tomaten" />
              {!ingredient && <button className="product-name-add" type="submit" disabled={!name.trim() || invalid} aria-label="Zutat übernehmen"><Plus /></button>}
            </div>
          </div>
          <div className="field-block">
            <Label htmlFor="diary-ingredient-amount">{portion ? "Menge für die gewählte Portion (optional)" : "Menge (optional)"}</Label>
            <div className="quantity-picker">{quantities.map(value => <button key={value} type="button" className={numericAmount === value ? "quantity-button active" : "quantity-button"}
              aria-pressed={numericAmount === value} onClick={() => setAmount(String(value))}>{value}</button>)}</div>
            <Input id="diary-ingredient-amount" value={amount} onChange={event => setAmount(event.target.value)} inputMode="decimal" maxLength={24}
              placeholder="Andere Menge" aria-invalid={invalid} />
            {invalid && <small>Gib eine Zahl größer als null ein. Einheiten wählst du darunter aus.</small>}
          </div>
          <div className="field-block">
            <Label>Einheit</Label>
            <div className="unit-picker" role="group" aria-label="Einheit">{shoppingUnits.map(value => <button key={value} type="button" className={unit === value ? "active" : ""}
              aria-pressed={unit === value} onClick={() => setUnit(unit === value ? "" : value)}>{value}</button>)}</div>
          </div>
          <div className="field-block"><Label htmlFor="diary-ingredient-detail">Beschreibung (optional)</Label>
            <Input id="diary-ingredient-detail" value={detail} onChange={event => setDetail(event.target.value)} placeholder="z. B. fein gehackt" />
          </div>
          {numericAmount !== null && <label className="diary-ingredient-estimate"><input type="checkbox" checked={estimated} onChange={event => setEstimated(event.target.checked)} />Menge geschätzt</label>}
          {ingredient && <label className="diary-ingredient-status">Status<select value={status} onChange={event => setStatus(event.target.value)}>
            {Object.entries(ingredientLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>}
        </div></div>
        <SheetFooter className="editor-sheet-footer item-dialog-footer">
          {ingredient && <Button type="button" variant="outline" className="delete-button" onClick={onRemove}><Trash2 />Entfernen</Button>}
          <Button type="submit" disabled={!name.trim() || invalid}>{ingredient ? "Übernehmen" : "Hinzufügen"}</Button>
        </SheetFooter>
      </form>
    </SheetContent>
  </Sheet>;
}
