import type { HouseholdData } from "@/lib/household-data";
import { initialRecipes, legacyVersions, type Recipe } from "@/features/recipes/model";
import { laneColors, type HouseholdTask, type TaskLane } from "@/features/tasks/model";

// Only for importing pre-IndexedDB households. A normal reload must keep the original snapshot.
export function normalizeLegacyHousehold(data: HouseholdData): HouseholdData {
  return {
    ...data,
    recipes: (data.recipes as Recipe[]).map((recipe) => {
      const seed = initialRecipes.find((entry) => entry.id === recipe.id);
      const restored = {
        ...recipe,
        variantGroups: recipe.variantGroups ?? seed?.variantGroups,
        steps: (recipe.steps ?? seed?.steps ?? []).map((step) =>
          step.id === "b1" &&
          step.text ===
            "Mehl und Hefe mischen. Milch, Eier und Butter zugeben und alles zu einem geschmeidigen Teig kneten."
            ? { ...step, text: initialRecipes[0].steps![0].text }
            : step,
        ),
      };
      return { ...restored, versions: legacyVersions(restored) };
    }),
    tasks: (data.tasks as HouseholdTask[]).map((task) => ({
      ...task,
      status: task.status ?? (task.done ? "done" : "open"),
      assignee: task.assignee ?? "Gemeinsam",
    })),
    taskLanes: (data.taskLanes as TaskLane[]).map((lane, index) => ({
      ...lane,
      title: lane.title === "Erledigt" ? "Warten auf" : lane.title,
      color: lane.color ?? laneColors[index % laneColors.length],
    })),
  };
}
