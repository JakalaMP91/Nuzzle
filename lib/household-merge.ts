import type { HouseholdData } from "./household-data.ts";
import { createSyncReview, mergeObjectList, mergeStringList, sameSyncValue, type MergeEntry, type SyncChoices, type SyncConflict } from "./sync-merge.ts";

const shoppingLabels = {
  items: "Einkaufsliste",
  recent: "Einkaufsvorschläge",
  recipeRecent: "Rezeptzutaten im Einkauf",
  pantry: "Vorrat",
  purchaseHistory: "Einkaufshistorie",
} satisfies Partial<Record<keyof HouseholdData, string>>;
type ShoppingKey = keyof typeof shoppingLabels;
type Id = MergeEntry["id"];
export type MergeConflictArea = "shopping" | "recipes" | "tasks";

const productName = (entry: MergeEntry) => typeof entry.name === "string" ? entry.name.trim().toLocaleLowerCase("de-DE") : undefined;
const uniqueShoppingKeys: Partial<Record<ShoppingKey, (entry: MergeEntry) => Id | undefined>> = {
  pantry: productName,
  recent: (entry) => entry.iconPreference ? `icon:${productName(entry)}` : typeof entry.frequentKey === "string" ? `frequent:${entry.frequentKey}` : undefined,
  purchaseHistory: (entry) => (entry.item as MergeEntry | undefined)?.id,
};

function resolveCombinedDuplicates(
  local: unknown[], cloud: unknown[], merged: unknown[],
  key: ShoppingKey, keyOf: (entry: MergeEntry) => Id | undefined,
  choose: ReturnType<typeof createSyncReview>["choose"],
) {
  const group = (entries: unknown[]) => {
    const groups = new Map<Id, MergeEntry[]>();
    for (const entry of entries as MergeEntry[]) {
      const match = keyOf(entry);
      if (match === undefined) continue;
      const list = groups.get(match);
      if (list) list.push(entry);
      else groups.set(match, [entry]);
    }
    return groups;
  };
  const left = group(local), right = group(cloud);
  let result = merged as MergeEntry[];
  for (const [match, entries] of group(merged)) {
    if (new Set(entries.map(({ id }) => id)).size < 2) continue;
    const a = left.get(match) ?? [], b = right.get(match) ?? [];
    const includesAll = (side: MergeEntry[]) => entries.every(({ id }) => side.some((entry) => entry.id === id));
    if (includesAll(a) || includesAll(b)) continue;
    const first = entries[0];
    const label = first.name ?? (first.item as MergeEntry | undefined)?.name ?? shoppingLabels[key];
    const selected = choose(JSON.stringify([key, "duplicate", match]), String(label) + " · doppelte Einträge", a, b);
    result = result.flatMap((entry) => entry === first ? selected : keyOf(entry) === match ? [] : [entry]);
  }
  return result;
}

// Both variants retain task fields changed on only one side. The user decides
// which side supplies the remaining fields when the edits overlap.
function taskVariants(base: MergeEntry, local: MergeEntry, cloud: MergeEntry): [MergeEntry, MergeEntry] {
  const left = { ...local }, right = { ...cloud };
  for (const key of new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(cloud)])) {
    const source = sameSyncValue(base[key], local[key]) ? cloud : sameSyncValue(base[key], cloud[key]) ? local : null;
    if (!source) continue;
    if (Object.hasOwn(source, key)) left[key] = right[key] = source[key];
    else { delete left[key]; delete right[key]; }
  }
  return [left, right];
}

export function mergeHousehold(
  base: HouseholdData, local: HouseholdData, remote: HouseholdData,
  onConflict?: (area: MergeConflictArea) => void,
  resolution?: { choices?: SyncChoices; onConflict?: (conflicts: SyncConflict[]) => void },
): HouseholdData | null {
  const { choose, conflicts } = createSyncReview(resolution?.choices);
  const merged = { ...base };
  const shoppingKeys = Object.keys(shoppingLabels) as ShoppingKey[];

  for (const key of shoppingKeys) {
    const count = conflicts.length;
    const list = mergeObjectList(base[key], local[key], remote[key], { key, label: shoppingLabels[key], choose, ordered: true });
    const keyOf = uniqueShoppingKeys[key];
    merged[key] = keyOf && count === conflicts.length ? resolveCombinedDuplicates(local[key], remote[key], list, key, keyOf, choose) : list;
  }
  let firstArea: MergeConflictArea | undefined = conflicts.length ? "shopping" : undefined;

  const beforeRecipes = conflicts.length;
  merged.recipes = mergeObjectList(base.recipes, local.recipes, remote.recipes, { key: "recipes", label: "Kochbuch", choose });
  merged.customCategories = mergeStringList(base.customCategories, local.customCategories, remote.customCategories);
  if (conflicts.length > beforeRecipes) firstArea ??= "recipes";

  const beforeTasks = conflicts.length;
  merged.taskLanes = mergeObjectList(base.taskLanes, local.taskLanes, remote.taskLanes, { key: "taskLanes", label: "Aufgabenbereiche", choose, ordered: true });
  merged.tasks = mergeObjectList(base.tasks, local.tasks, remote.tasks, { key: "tasks", label: "Aufgaben", choose, ordered: true, acceptOneSidedOrder: true, mergeEntry: taskVariants });
  if (conflicts.length === beforeTasks) {
    const knownLanes = new Set(([...base.taskLanes, ...local.taskLanes, ...remote.taskLanes] as MergeEntry[]).map((lane) => lane.id));
    const remaining = new Set((merged.taskLanes as MergeEntry[]).map((lane) => lane.id));
    const orphaned = (merged.tasks as MergeEntry[]).some((task) => typeof task.status === "string" && knownLanes.has(task.status) && !remaining.has(task.status));
    if (orphaned || (base.taskLanes.length && !remaining.size)) {
      const taskGroup = (data: HouseholdData) => ({ tasks: data.tasks, taskLanes: data.taskLanes });
      Object.assign(merged, choose("task-board", "Aufgaben mit ihren Bereichen", taskGroup(local), taskGroup(remote)));
    }
  }
  if (conflicts.length > beforeTasks) firstArea ??= "tasks";

  if (!firstArea) return merged;
  onConflict?.(firstArea);
  resolution?.onConflict?.(conflicts);
  return null;
}
