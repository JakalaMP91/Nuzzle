import type { CoffeeBackup } from "./coffee-import.ts";
import { createSyncReview, mergeObjectList, mergeStringList, sameSyncValue, type SyncChoices } from "./sync-merge.ts";

export function mergeCoffee(base: CoffeeBackup | null, local: CoffeeBackup, cloud: CoffeeBackup, choices?: SyncChoices) {
  const { choose, conflicts } = createSyncReview(choices);
  const coffees = mergeObjectList(base?.coffees ?? null, local.coffees, cloud.coffees, { key: "coffee", label: "Kaffeesammlung", choose }) as CoffeeBackup["coffees"];
  const profileNames = base
    ? mergeStringList(base.profileNames, local.profileNames, cloud.profileNames)
    : sameSyncValue(local.profileNames, cloud.profileNames)
      ? local.profileNames
      : choose("profileNames", "Profilvorschläge", local.profileNames, cloud.profileNames);
  return { data: { coffees, profileNames }, conflicts };
}
