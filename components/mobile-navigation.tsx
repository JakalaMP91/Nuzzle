"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function MobileNavigation({ active, children }: { active: string; children: ReactNode }) {
  const rail = useRef<HTMLDivElement>(null);
  const railId = useId();
  const [edges, setEdges] = useState({ left: false, right: false });

  function updateEdges(element: HTMLDivElement) {
    const left = element.scrollLeft > 1;
    const right = element.scrollWidth - element.clientWidth - element.scrollLeft > 1;
    setEdges(previous => previous.left === left && previous.right === right ? previous : { left, right });
  }

  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    const revealActive = () => {
      if (!element.clientWidth) return;
      const current = element.querySelector<HTMLElement>('[aria-current="page"]');
      if (current) {
        const viewport = element.getBoundingClientRect();
        const item = current.getBoundingClientRect();
        const leftInset = element.scrollLeft > 1 ? 32 : 0;
        const rightInset = element.scrollWidth - element.clientWidth - element.scrollLeft > 1 ? 32 : 0;
        if (item.left < viewport.left + leftInset) element.scrollLeft += item.left - viewport.left - leftInset;
        else if (item.right > viewport.right - rightInset) element.scrollLeft += item.right - viewport.right + rightInset;
      }
      updateEdges(element);
    };
    const frame = requestAnimationFrame(revealActive);
    const observer = new ResizeObserver(revealActive);
    observer.observe(element);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [active]);

  function move(direction: number) {
    const element = rail.current;
    if (!element) return;
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollBy({ left: direction * Math.max(element.clientWidth * 0.6, 74), behavior: smooth ? "smooth" : "auto" });
  }

  return <nav className="bottom-nav" aria-label="Mobile Navigation">
    <div id={railId} ref={rail} className="bottom-nav-scroll" onScroll={event => updateEdges(event.currentTarget)}>
      {children}
    </div>
    {edges.left && <button className="bottom-nav-edge bottom-nav-edge--left" type="button" aria-controls={railId}
      aria-label="Vorherige Funktionen zeigen" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></button>}
    {edges.right && <button className="bottom-nav-edge bottom-nav-edge--right" type="button" aria-controls={railId}
      aria-label="Weitere Funktionen zeigen" onClick={() => move(1)}><ChevronRight aria-hidden="true" /></button>}
  </nav>;
}
