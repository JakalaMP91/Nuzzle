import { useEffect, useRef } from 'react';

const smooth = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' as const : 'smooth' as const;
export const reveal = (node: Element | null) => node?.scrollIntoView({ block: 'nearest', behavior: smooth() });
/** Scrolls something into view when it unfolds or when it was asked for by a tap elsewhere. */
export function useReveal<T extends Element>(when: unknown) {
  const node = useRef<T>(null);
  useEffect(() => { if (when) reveal(node.current); }, [when]);
  return node;
}
