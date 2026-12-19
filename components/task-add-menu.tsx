"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

export function TaskAddMenu({ onTask, onLane }: { onTask: () => void; onLane: () => void }) {
  return <AddActionMenu label="Element hinzufügen" icon={<Plus />} floating options={[
    { label: "Aufgabe hinzufügen", icon: <Plus />, onSelect: onTask },
    { label: "Bereich hinzufügen", icon: <Plus />, onSelect: onLane },
  ]} />;
}

export function AddActionMenu({ label, icon, options, hint, className = "", floating = false, disabled = false }: {
  label: string;
  icon: ReactNode;
  options: { label: string; icon: ReactNode; onSelect: () => void; priority?: "primary" | "secondary" | "tertiary" | "standard" }[];
  hint?: string;
  className?: string;
  floating?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const openedByHover = useRef(false);
  const optionsId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  return <div ref={container} className={(floating ? "task-add-menu" : "diary-deviation-menu") + (className ? " " + className : "")}
    onPointerEnter={event => { if (event.pointerType === "mouse" && !disabled) { openedByHover.current = true; setOpen(true); } }}
    onPointerLeave={event => { if (event.pointerType === "mouse") { openedByHover.current = false; setOpen(false); } }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}
    onKeyDown={event => { if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); } }}>
    <Button ref={trigger} type="button" className={floating ? "fab task-add-menu__trigger" : undefined} variant={floating ? "default" : "outline"}
      disabled={disabled} aria-expanded={open && !disabled} aria-controls={open && !disabled ? optionsId : undefined}
      onClick={event => { if (event.detail !== 0 && openedByHover.current) { openedByHover.current = false; setOpen(true); } else setOpen(value => !value); }}>{icon}{label}</Button>
    {open && !disabled && <div className="task-add-menu__options" id={optionsId}>
      {hint && <p className="diary-deviation-hint">{hint}</p>}
      {options.map(option => <Button key={option.label} type="button" variant="outline" data-priority={option.priority}
        onClick={() => { setOpen(false); option.onSelect(); }}>{option.icon}{option.label}</Button>)}
    </div>}
  </div>;
}
