import { Check, CircleAlert, ExternalLink, Pencil, Plus, Star } from "lucide-react";
import type { ShoppingNameMatch } from "@/lib/shopping-similarity";
import type { Ingredient, Recipe } from "./model";
import { type ShoppingItem, itemDetail } from "@/features/shopping/model";
import { ProductGlyph } from "@/features/shopping/product-glyph";

export function HighlightedInstruction({ text }: { text: string }) {
  const parts = text.split(
    /(\b(?:ca\.?\s*)?\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:Sekunden?|Sek\.?|Minuten?|Min\.?|Stunden?|Std\.?|h))(?=\s|[,.!?;:]|$)/gi,
  );
  return (
    <p>
      {parts.map((part, index) =>
        index % 2 ? (
          <mark className="recipe-time" key={index}>
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </p>
  );
}

function recipeSource(recipe: Recipe): { label: string; href?: string } {
  if (recipe.sourceUrl) {
    try {
      const url = new URL(recipe.sourceUrl);
      if (url.protocol === "https:" || url.protocol === "http:")
        return { label: url.hostname.replace(/^www\./i, ""), href: url.href };
    } catch {
      /* Ältere oder defekte lokale Quellenangaben nicht als Link öffnen. */
    }
  }
  return {
    label:
      recipe.sourceType === "images"
        ? "Bilder"
        : recipe.sourceType === "pdf"
          ? "PDF"
          : recipe.sourceType === "text"
            ? "Text"
            : "Manuell",
  };
}
export function RecipeSourceLine({ recipe }: { recipe: Recipe }) {
  const source = recipeSource(recipe);
  return (
    <div className="recipe-source-line">
      <span>Quelle</span>
      {source.href ? (
        <a href={source.href} target="_blank" rel="noopener noreferrer">
          {source.label}
          <ExternalLink aria-hidden="true" />
        </a>
      ) : (
        <strong>{source.label}</strong>
      )}
    </div>
  );
}

export function StarRating({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="star-rating" aria-label={value ? `${value} von 5 Sternen` : "Noch nicht bewertet"}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button type="button" key={star} onClick={() => onChange(star)} aria-label={`${star} Sterne`}>
          <Star className={star <= value ? "filled" : ""} />
        </button>
      ))}
    </div>
  );
}

export function RecipeIngredientTile({
  ingredient,
  item,
  selected,
  listMatch,
  onToggle,
  onEdit,
}: {
  ingredient: Ingredient;
  item?: ShoppingItem;
  selected: boolean;
  listMatch?: ShoppingNameMatch | null;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const warning =
    listMatch?.kind === "exact"
      ? "Schon auf Liste"
      : listMatch
        ? `Bereits ähnlich auf der Liste: ${listMatch.name}`
        : "";
  return (
    <div className="recipe-shopping-tile-wrap">
      <button
        type="button"
        className={`shopping-item recipe-shopping-tile ${selected ? "recipe-shopping-tile--selected" : "shopping-item--suggestion"} ${listMatch ? "recipe-shopping-tile--duplicate" : ""}`}
        onClick={onToggle}
        aria-label={`${ingredient.name} ${selected ? "aus Auswahl entfernen" : "zum Einkauf auswählen"}${warning ? `, ${warning}` : ""}`}
        aria-pressed={selected}
      >
        <ProductGlyph name={item?.name ?? ingredient.name} iconOverride={item?.iconOverride} quiet={!selected} />
        <span className="recipe-tile-action" aria-hidden="true">
          {selected ? <Check /> : <Plus />}
        </span>
        <span className="item-copy">
          <span className="item-title-row">
            <strong>{item?.name ?? ingredient.name}</strong>
          </span>
          <span className="item-detail">
            {item
              ? [itemDetail(item), item.note].filter(Boolean).join(" · ") || "Ohne Mengenangabe"
              : ingredient.detail || "Ohne Mengenangabe"}
          </span>
          {warning && (
            <span className="recipe-tile-warning">
              <CircleAlert />
              <span>{warning}</span>
            </span>
          )}
        </span>
      </button>
      <button
        className="recipe-tile-edit"
        type="button"
        onClick={onEdit}
        aria-label={`${ingredient.name} vor dem Übertragen bearbeiten`}
      >
        <Pencil />
      </button>
    </div>
  );
}
