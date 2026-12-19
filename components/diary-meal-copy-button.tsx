import { Copy } from "lucide-react";

export function DiaryMealCopyButton({ title, onCopy }: { title: string; onCopy: () => void }) {
  return <button type="button" className="diary-record-copy" aria-label={title + " kopieren"}
    title="Mahlzeit kopieren" onClick={onCopy}><Copy size={17} aria-hidden="true" /></button>;
}
