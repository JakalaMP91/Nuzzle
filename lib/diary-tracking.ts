export const optionalDiaryKinds = ["stress", "sleep", "stool", "sport", "treatment"] as const;
export type OptionalDiaryKind = typeof optionalDiaryKinds[number];

export function validHiddenDiaryKinds(value: unknown): value is OptionalDiaryKind[] {
  return Array.isArray(value) && value.length <= optionalDiaryKinds.length &&
    value.every(kind => optionalDiaryKinds.includes(kind)) && new Set(value).size === value.length;
}

export function hiddenDiaryKinds(value: unknown): OptionalDiaryKind[] {
  return validHiddenDiaryKinds(value) ? value : [];
}
