"use client";

export function DiaryNumberScale({ label, values, value, onSelect, describe }: {
  label: string;
  values: number[];
  value: unknown;
  onSelect: (value: number) => void;
  describe?: (value: number) => string;
}) {
  return <div role="group" aria-label={label}>
    <strong>{label}{typeof value === "number" ? " · " + value.toLocaleString("de-DE") : ""}</strong>
    <div className="diary-scale">{values.map(number => <button key={number} type="button" aria-pressed={value === number}
      aria-label={describe?.(number)} title={describe?.(number)} onClick={() => onSelect(number)}>{number.toLocaleString("de-DE")}</button>)}</div>
  </div>;
}
