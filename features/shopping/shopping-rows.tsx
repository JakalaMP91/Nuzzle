import { useRef } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { itemDetail, type ShoppingItem } from "./model";
import { ProductGlyph } from "./product-glyph";

export function SuggestionRow({
  item,
  onAdd,
  onEdit,
}: {
  item: ShoppingItem;
  onAdd: (item: ShoppingItem) => void;
  onEdit: () => void;
}) {
  const touch = useRef<{ x: number; y: number; start: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  return (
    <div className="suggestion-wrap">
      <button
        className="shopping-item shopping-item--suggestion"
        onClick={() => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          onAdd(item);
        }}
        type="button"
        aria-label={`${item.name}, zur Einkaufsliste hinzufügen`}
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          if (event.pointerType === "touch" || (event.pointerType === "mouse" && event.button === 0))
            touch.current = { x: event.clientX, y: event.clientY, start: Date.now(), moved: false };
        }}
        onPointerMove={(event) => {
          if (touch.current && Math.hypot(event.clientX - touch.current.x, event.clientY - touch.current.y) > 8)
            touch.current.moved = true;
        }}
        onPointerCancel={() => {
          touch.current = null;
        }}
        onPointerUp={(event) => {
          const gesture = touch.current;
          touch.current = null;
          if (gesture && !gesture.moved && Date.now() - gesture.start >= 450) {
            event.preventDefault();
            suppressClick.current = true;
            onEdit();
            window.setTimeout(() => {
              suppressClick.current = false;
            }, 700);
          }
        }}
      >
        <ProductGlyph name={item.name} iconOverride={item.iconOverride} quiet />
        <span className="item-copy">
          <span className="item-title-row">
            <strong>{item.name}</strong>
          </span>
          <span className="item-detail">{itemDetail(item) || "Ohne Mengenangabe"}</span>
        </span>
      </button>
      <button className="suggestion-edit" type="button" onClick={onEdit} aria-label={`${item.name} bearbeiten`}>
        <Pencil />
      </button>
    </div>
  );
}

export function ShoppingRow({
  item,
  isNew,
  onComplete,
  onEdit,
  onMove,
  dragging,
  dropPosition,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: {
  item: ShoppingItem;
  isNew?: boolean;
  onComplete: () => void;
  onEdit: () => void;
  onMove: (direction: -1 | 1) => void;
  dragging?: boolean;
  dropPosition?: "before" | "after";
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
}) {
  return (
    <article
      data-shopping-id={item.id}
      className={`shopping-item ${isNew ? "shopping-item--new" : ""} ${dragging ? "is-dragging" : ""} ${dropPosition ? `drop-${dropPosition}` : ""}`}
      role="button"
      tabIndex={0}
      aria-label={`${item.name}${isNew ? ", neu" : ""} abhaken`}
      aria-describedby={`shopping-move-${item.id}`}
      aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown"
      onClick={onComplete}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.altKey && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault();
          onMove(event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1);
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onComplete();
        }
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      <span hidden id={`shopping-move-${item.id}`}>
        Mit Alt und Pfeiltasten verschieben
      </span>
      <ProductGlyph name={item.name} iconOverride={item.iconOverride} />
      <div className="item-copy">
        <div className="item-title-row">
          <h2>{item.name}</h2>
          {item.source && <span className="recipe-source">{item.source}</span>}
        </div>
        <p>
          {itemDetail(item)}
          {item.note && (
            <span>
              {itemDetail(item) ? " · " : ""}
              {item.note}
            </span>
          )}
        </p>
      </div>
      {isNew && (
        <span className="shopping-ribbon" aria-hidden="true">
          <span>Neu</span>
        </span>
      )}
      <Button
        className="shopping-edit"
        variant="ghost"
        size="icon"
        aria-label={`${item.name} bearbeiten`}
        onClick={(event) => {
          event.stopPropagation();
          onEdit();
        }}
        onKeyDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <Pencil />
      </Button>
    </article>
  );
}
