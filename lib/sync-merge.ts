export type SyncSide = "local" | "cloud";
export type SyncConflict = { key: string; label: string; local: unknown; cloud: unknown };
export type SyncChoices = ReadonlyMap<string, SyncSide>;
export type MergeEntry = Record<string, unknown> & { id: string | number };
type Choose = <T>(key: string, label: string, local: T, cloud: T) => T;

export function createSyncReview(choices?: SyncChoices) {
  const conflicts: SyncConflict[] = [];
  const choose: Choose = (key, label, local, cloud) => {
    const side = choices?.get(key);
    if (!side) conflicts.push({ key, label, local, cloud });
    return side === "cloud" ? cloud : local;
  };
  return { choose, conflicts };
}

// Property order is immaterial, but arrays retain their order.
export function sameSyncValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
      a.every((value, i) => sameSyncValue(value, b[i]));
  }
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameSyncValue(left[key], right[key]));
}

export function mergeStringList<T>(base: T[], local: T[], cloud: T[]): T[] {
  if (sameSyncValue(local, cloud) || sameSyncValue(base, cloud)) return local;
  if (sameSyncValue(base, local)) return cloud;
  const before = new Set(base), left = new Set(local), right = new Set(cloud);
  return [...new Set([...right, ...left])].filter((value) => !before.has(value) || (left.has(value) && right.has(value)));
}

function indexEntries(entries: unknown[]) {
  const index = new Map<MergeEntry["id"], MergeEntry>();
  for (const value of entries) {
    if (!value || typeof value !== "object") return null;
    const entry = value as MergeEntry;
    if ((typeof entry.id !== "number" && typeof entry.id !== "string") || index.has(entry.id)) return null;
    index.set(entry.id, entry);
  }
  return index;
}

export function mergeObjectList(
  base: unknown[] | null, local: unknown[], cloud: unknown[],
  options: {
    key: string; label: string; choose: Choose;
    ordered?: boolean;
    acceptOneSidedOrder?: boolean;
    mergeEntry?: (base: MergeEntry, local: MergeEntry, cloud: MergeEntry) => [MergeEntry, MergeEntry];
  },
): unknown[] {
  if (sameSyncValue(local, cloud) || sameSyncValue(base, cloud)) return local;
  if (sameSyncValue(base, local)) return cloud;
  const { key, label, choose } = options;
  const before = indexEntries(base ?? []), left = indexEntries(local), right = indexEntries(cloud);
  if (!before || !left || !right) return choose(key, label, local, cloud);

  const merged = new Map<MergeEntry["id"], MergeEntry>();
  for (const id of new Set([...right.keys(), ...left.keys()])) {
    const original = before.get(id), a = left.get(id), b = right.get(id);
    let value: MergeEntry | undefined;
    if (sameSyncValue(a, b) || (base && sameSyncValue(original, b))) value = a;
    else if (base && sameSyncValue(original, a)) value = b;
    else {
      const [localVersion, cloudVersion] = original && a && b && options.mergeEntry ? options.mergeEntry(original, a, b) : [a, b];
      const name = a?.title ?? a?.name ?? b?.title ?? b?.name ??
        ((a?.item ?? b?.item) as MergeEntry | undefined)?.name ?? label;
      const itemKey = JSON.stringify([key, id]);
      value = sameSyncValue(localVersion, cloudVersion) ? localVersion : choose(itemKey, String(name), localVersion, cloudVersion);
    }
    if (value) merged.set(id, value);
  }
  if (!options.ordered) return [...merged.values()];

  // Use the original orders, including any item restored against a deletion.
  const leftOrder = [...left.keys()].filter((id) => merged.has(id));
  const rightOrder = [...right.keys()].filter((id) => merged.has(id));
  if (options.acceptOneSidedOrder) {
    const old = [...before.keys()], a = [...left.keys()], b = [...right.keys()];
    const order = sameSyncValue(a, b) || sameSyncValue(old, b) ? leftOrder : sameSyncValue(old, a) ? rightOrder : null;
    if (order?.length === merged.size) return order.map((id) => merged.get(id)!);
  }
  const shared = leftOrder.filter((id) => right.has(id));
  const sharedRight = rightOrder.filter((id) => left.has(id));
  if (!sameSyncValue(shared, sharedRight)) {
    const names = (order: MergeEntry["id"][]) => order.map((id) => {
      const entry = merged.get(id);
      return String(entry?.title ?? entry?.name ?? (entry?.item as MergeEntry | undefined)?.name ?? "Eintrag");
    });
    const order = choose(key + ":order", label + " · Reihenfolge",
      { order: leftOrder, Reihenfolge: names(leftOrder) }, { order: rightOrder, Reihenfolge: names(rightOrder) }).order;
    return [...new Set([...order, ...merged.keys()])].map((id) => merged.get(id)!);
  }

  const order: MergeEntry["id"][] = [];
  let rightIndex = 0;
  for (const id of leftOrder) {
    if (right.has(id)) {
      while (rightOrder[rightIndex] !== id) order.push(rightOrder[rightIndex++]);
      rightIndex++;
    }
    order.push(id);
  }
  return [...order, ...rightOrder.slice(rightIndex)].map((id) => merged.get(id)!);
}
