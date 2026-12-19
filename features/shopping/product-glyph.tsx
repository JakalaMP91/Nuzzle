import { createContext, useContext, useRef } from "react";
import { getProductIcon, productIconCatalog, type ProductIcon } from "@/lib/product-icon";
import { productKey } from "./model";

export const ProductIconContext = createContext<Record<string, ProductIcon | "auto">>({});
export function ProductGlyph({
  name,
  iconOverride,
  quiet = false,
}: {
  name: string;
  iconOverride?: ProductIcon | null;
  quiet?: boolean;
}) {
  const preferences = useContext(ProductIconContext);
  const preferred = preferences[productKey(name)];
  const icon = preferred === "auto" ? getProductIcon(name) : (preferred ?? iconOverride ?? getProductIcon(name));
  return <ProductIconGlyph icon={icon} quiet={quiet} />;
}

export function ProductIconGlyph({ icon, quiet = false }: { icon: ProductIcon; quiet?: boolean }) {
  const option = productIconCatalog.find((entry) => entry.icon === icon);
  const emoji = option && "emoji" in option ? option.emoji : null;
  const asset = option && "asset" in option ? option.asset : null;
  return (
    <span
      className={`product-glyph product-glyph--${icon} product-glyph--emoji${quiet ? " product-glyph--quiet" : ""}`}
      data-group={option?.group}
      aria-hidden="true"
    >
      {asset ? (
        <img className="product-image" src={asset} alt="" />
      ) : (
        <span className="product-emoji">{emoji ?? "📦"}</span>
      )}
    </span>
  );
}

export function EditableProductGlyph({ name, onEdit }: { name: string; onEdit: () => void }) {
  const gesture = useRef<{ x: number; y: number; timer: number; fired: boolean } | null>(null);
  const suppressClick = useRef(false);
  return (
    <button
      type="button"
      className="recipe-product-icon"
      aria-label={`Symbol für ${name} ändern`}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const state = { x: event.clientX, y: event.clientY, timer: 0, fired: false };
        gesture.current = state;
        state.timer = window.setTimeout(() => {
          if (gesture.current !== state) return;
          state.fired = true;
          suppressClick.current = true;
          onEdit();
        }, 450);
      }}
      onPointerMove={(event) => {
        const current = gesture.current;
        if (current && Math.hypot(event.clientX - current.x, event.clientY - current.y) > 8) {
          window.clearTimeout(current.timer);
          gesture.current = null;
        }
      }}
      onPointerUp={() => {
        const current = gesture.current;
        if (current) {
          window.clearTimeout(current.timer);
          if (current.fired)
            window.setTimeout(() => {
              suppressClick.current = false;
            }, 700);
        }
        gesture.current = null;
      }}
      onPointerCancel={() => {
        if (gesture.current) window.clearTimeout(gesture.current.timer);
        gesture.current = null;
      }}
      onClick={() => {
        if (suppressClick.current) {
          suppressClick.current = false;
          return;
        }
        onEdit();
      }}
    >
      <ProductGlyph name={name} quiet />
    </button>
  );
}
