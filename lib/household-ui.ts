const uiKey = "nest-ui-v1";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && !!value && !Array.isArray(value);
}

function flags(value: unknown) {
  return record(value)
    ? Object.fromEntries(
        Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"),
      )
    : {};
}

function ids(value: unknown) {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

export function readHouseholdUI() {
  let parsed: unknown;
  try {
    const current = window.localStorage.getItem(uiKey);
    parsed =
      current === null ? JSON.parse(window.localStorage.getItem("nest-local-v1") ?? "null")?.ui : JSON.parse(current);
  } catch {
    /* UI defaults are safe independently of household recovery. */
  }
  const ui = record(parsed) ? parsed : {};
  const queries = record(ui.queries) ? ui.queries : {};
  const comments = record(ui.readTaskComments) ? ui.readTaskComments : {};
  const views = ["home", "shopping", "recipes", "tasks", "settings", "diary", "coffee", "dashboard3d"] as const;
  const sortModes = ["custom", "alphabetical", "chronological"] as const;
  const recipeSorts = ["alphabetical", "chronological"] as const;
  const taskViews = ["board", "calendar"] as const;
  return {
    view: views.find((view) => view === ui.view),
    sortMode:
      sortModes.find((mode) => mode === ui.sortMode) ??
      (typeof ui.sortAlpha === "boolean"
        ? ui.sortAlpha
          ? ("alphabetical" as const)
          : ("custom" as const)
        : undefined),
    recipeSort: recipeSorts.find((sort) => sort === ui.recipeSort),
    category: typeof ui.category === "string" ? ui.category : undefined,
    taskView: taskViews.find((view) => view === ui.taskView),
    queries: {
      shopping: typeof queries.shopping === "string" ? queries.shopping : "",
      recipes: typeof queries.recipes === "string" ? queries.recipes : "",
    },
    readTaskComments: Object.fromEntries(Object.entries(comments).map(([key, value]) => [key, ids(value)])),
    introducedRecipeIds: ids(ui.introducedRecipeIds),
    viewedRecipeIds: ids(ui.viewedRecipeIds),
    editorSections: flags(ui.editorSections),
    openShelves: flags(ui.openShelves),
  };
}

export function saveHouseholdUI(ui: ReturnType<typeof readHouseholdUI>) {
  try {
    window.localStorage.setItem(uiKey, JSON.stringify(ui));
  } catch {
    /* A missing view preference must never prevent an IndexedDB save. */
  }
}
