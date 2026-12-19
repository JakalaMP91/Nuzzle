import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ShoppingBasket } from "lucide-react";
import { itemDetail, type ShoppingItem } from "./model";
import { ShoppingRow } from "./shopping-rows";

export type ShoppingDropTarget = { itemId: number | null; position: "before" | "after" };

type ShoppingGesture = {
  pointerId: number;
  x: number;
  y: number;
  dragging: boolean;
  touch: boolean;
  scrolling: boolean;
  held: boolean;
  moved: boolean;
  lastY: number;
  timer?: number;
};

function shoppingTargetFromPoint(x: number, y: number): ShoppingDropTarget | null {
  const card = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-shopping-id]");
  if (!card?.dataset.shoppingId) return null;
  const rect = card.getBoundingClientRect();
  const horizontal = x - (rect.left + rect.width / 2);
  const vertical = y - (rect.top + rect.height / 2);
  const offset = Math.abs(horizontal) > Math.abs(vertical) ? horizontal : vertical;
  return { itemId: Number(card.dataset.shoppingId), position: offset < 0 ? "before" : "after" };
}

export function OpenShoppingList({
  sortedItems,
  query,
  newItems,
  actions,
}: {
  sortedItems: ShoppingItem[];
  query: string;
  newItems: number[];
  actions: {
    complete: (item: ShoppingItem) => void;
    edit: (item: ShoppingItem) => void;
    reorder: (itemId: number, target: ShoppingDropTarget) => void;
    showNotice: (message: string) => void;
  };
}) {
  const { complete, edit, reorder, showNotice } = actions;
  const [draggingItemId, setDraggingItemId] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<ShoppingDropTarget | null>(null);
  const pointer = useRef<ShoppingGesture | null>(null);
  const dragPoint = useRef<{ x: number; y: number } | null>(null);
  const scrollFrame = useRef<number | null>(null);
  const suppressClick = useRef(false);

  function cancelFrame() {
    if (scrollFrame.current !== null) window.cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = null;
  }

  useEffect(
    () => () => {
      if (pointer.current?.timer) window.clearTimeout(pointer.current.timer);
      cancelFrame();
    },
    [],
  );

  function finishDrag(itemId: number | null, target: ShoppingDropTarget | null) {
    if (itemId !== null && target && target.itemId !== itemId) reorder(itemId, target);
    cancelFrame();
    dragPoint.current = null;
    pointer.current = null;
    setDraggingItemId(null);
    setDropTarget(null);
  }

  function startAutoScroll() {
    if (scrollFrame.current !== null) return;
    const tick = () => {
      const point = dragPoint.current;
      if (!point) {
        scrollFrame.current = null;
        return;
      }
      const edge = 105;
      const amount =
        point.y < edge
          ? -Math.ceil((edge - point.y) / 7)
          : point.y > window.innerHeight - edge
            ? Math.ceil((point.y - (window.innerHeight - edge)) / 7)
            : 0;
      if (amount) {
        window.scrollBy(0, amount);
        setDropTarget(shoppingTargetFromPoint(point.x, point.y));
      }
      scrollFrame.current = window.requestAnimationFrame(tick);
    };
    scrollFrame.current = window.requestAnimationFrame(tick);
  }

  function beginDrag(event: PointerEvent<HTMLElement>, itemId: number) {
    if (event.button !== 0) return;
    const gesture: ShoppingGesture = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      lastY: event.clientY,
      touch: event.pointerType === "touch",
      dragging: false,
      scrolling: false,
      held: false,
      moved: false,
    };
    pointer.current = gesture;
    if (!gesture.touch && event.pointerType !== "mouse") return;
    const element = event.currentTarget;
    gesture.timer = window.setTimeout(() => {
      if (pointer.current !== gesture || gesture.scrolling || gesture.dragging) return;
      gesture.held = true;
      gesture.dragging = true;
      suppressClick.current = true;
      if (element.isConnected) element.setPointerCapture(gesture.pointerId);
      setDraggingItemId(itemId);
    }, 350);
  }

  function dragItem(event: PointerEvent<HTMLElement>, itemId: number) {
    const gesture = pointer.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8;
    if (gesture.touch && !gesture.dragging) {
      if (gesture.scrolling || moved) {
        if (gesture.timer) window.clearTimeout(gesture.timer);
        if (!gesture.scrolling) event.currentTarget.setPointerCapture(event.pointerId);
        gesture.scrolling = true;
        suppressClick.current = true;
        window.scrollBy(0, gesture.lastY - event.clientY);
        gesture.lastY = event.clientY;
      }
      return;
    }

    dragPoint.current = { x: event.clientX, y: event.clientY };
    if (gesture.held && !gesture.moved && moved) {
      gesture.moved = true;
      startAutoScroll();
    }
    if (!gesture.dragging && moved) {
      gesture.dragging = true;
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDraggingItemId(itemId);
      startAutoScroll();
    }
    if (gesture.dragging) {
      event.preventDefault();
      setDropTarget(shoppingTargetFromPoint(event.clientX, event.clientY));
    }
  }

  function dropItem(event: PointerEvent<HTMLElement>, item: ShoppingItem) {
    const gesture = pointer.current;
    if (gesture?.timer) window.clearTimeout(gesture.timer);
    if (gesture?.dragging) {
      event.preventDefault();
      const editOnRelease = gesture.held && !gesture.moved;
      finishDrag(
        editOnRelease ? null : item.id,
        editOnRelease ? null : shoppingTargetFromPoint(event.clientX, event.clientY),
      );
      if (editOnRelease) edit(item);
    }
    if (gesture?.dragging || gesture?.scrolling)
      window.setTimeout(
        () => {
          suppressClick.current = false;
        },
        gesture.held ? 700 : 0,
      );
    pointer.current = null;
  }

  function cancelDrag() {
    if (pointer.current?.timer) window.clearTimeout(pointer.current.timer);
    finishDrag(null, null);
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
  }

  function moveItem(item: ShoppingItem, direction: -1 | 1) {
    const index = sortedItems.findIndex((entry) => entry.id === item.id);
    const target = sortedItems[index + direction];
    if (!target) return;
    reorder(item.id, { itemId: target.id, position: direction < 0 ? "before" : "after" });
    showNotice(`${item.name} verschoben`);
  }

  const normalizedQuery = query.toLowerCase();
  const filtered = sortedItems.filter((item) =>
    `${item.name} ${itemDetail(item)} ${item.note ?? ""}`.toLowerCase().includes(normalizedQuery),
  );

  return (
    <div className="open-list" aria-label="Offene Einkaufsposten">
      {filtered.length === 0 ? (
        <div className="empty-list">
          <ShoppingBasket />
          <strong>{query ? "Nichts gefunden" : "Alles besorgt"}</strong>
          <span>{query ? "Versuche einen anderen Suchbegriff." : "Die Liste ist leer."}</span>
        </div>
      ) : (
        filtered.map((item) => (
          <ShoppingRow
            key={item.id}
            item={item}
            isNew={newItems.includes(item.id)}
            dragging={draggingItemId === item.id}
            dropPosition={dropTarget?.itemId === item.id ? dropTarget.position : undefined}
            onComplete={() => {
              if (!suppressClick.current) complete(item);
            }}
            onEdit={() => edit(item)}
            onMove={(direction) => moveItem(item, direction)}
            onPointerDown={(event) => beginDrag(event, item.id)}
            onPointerMove={(event) => dragItem(event, item.id)}
            onPointerUp={(event) => dropItem(event, item)}
            onPointerCancel={cancelDrag}
          />
        ))
      )}
    </div>
  );
}
