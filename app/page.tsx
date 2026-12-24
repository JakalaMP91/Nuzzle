"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleUserRound, CircleAlert, Search } from "lucide-react";
import { useHouseholdSync } from "@/lib/use-household-sync";
import { readHouseholdUI, saveHouseholdUI } from "@/lib/household-ui";
import { HouseholdRecovery } from "@/components/household-recovery";
import { householdBackup } from "@/features/settings/household-backup";
import { normalizeLegacyHousehold } from "@/features/shared/legacy-household";
import { useHouseholdNotices } from "@/lib/use-household-notices";
import type { HouseholdData } from "@/lib/household-data";
import { applyImageReplacements, applyTaskImageReplacements } from "@/lib/household-images";
import { useAppBack, type AppNavigation } from "@/lib/use-app-back";
import { usePushNotifications } from "@/lib/use-push-notifications";
import { CoffeeArea } from "@/components/coffee-area";
import { DiaryArea } from "@/components/diary-area";
import { NuzzleLoadingMark } from "@/components/nuzzle-loading-mark";
import { nuzzleRetryParam, nuzzleStartedEvent } from "@/lib/nuzzle-startup";
import { version as appVersion } from "../package.json";
import type { DiaryRecipe } from "@/lib/diary-display";
import { useShoppingState } from "@/features/shopping/use-shopping-state";
import { useRecipesState } from "@/features/recipes/use-recipes-state";
import { useTasksState } from "@/features/tasks/use-tasks-state";
import { useShoppingFeature } from "@/features/shopping/use-shopping-feature";
import { useRecipesFeature } from "@/features/recipes/use-recipes-feature";
import { useTasksFeature } from "@/features/tasks/use-tasks-feature";
import { ProductIconContext } from "@/features/shopping/product-glyph";
import type { ShoppingItem, PurchaseRecord } from "@/features/shopping/model";
import type { Recipe } from "@/features/recipes/model";
import type { HouseholdTask, TaskLane, TaskView } from "@/features/tasks/model";
import { type View, AppNav } from "@/features/navigation/app-navigation";
import { SettingsArea } from "@/features/settings/settings-area";
import { HomeOverview } from "@/features/home/home-overview";
import { ActionToastView, useActionToast } from "@/features/shared/action-toast";
import { useDetailRefresh } from "@/features/shared/use-detail-refresh";
import { useHouseholdIdentity } from "@/features/shared/use-household-identity";
import { DashboardArea } from "@/features/dashboard3d/dashboard-area";

export default function Home() {
  const [coffeeSettingsTarget, setCoffeeSettingsTarget] = useState<HTMLDivElement | null>(null);
  const [coffeeSync, setCoffeeSync] = useState<"checking" | "synced" | "saving" | "error">("checking");
  const [view, setCurrentView] = useState<View>("home");
  const [initialMeal, setInitialMeal] = useState<DiaryRecipe | "new-meal" | null>(null);
  const [coffeeCount, setCoffeeCount] = useState<number | null>(null);
  const [diarySymptom, setDiarySymptom] = useState<string | null>(null);
  const [diarySettingsOpen, setDiarySettingsOpen] = useState(false);
  const [diaryEditor, setDiaryEditor] = useState(false);
  const setView = useCallback((next: View) => {
    if (next !== "diary") setInitialMeal(null);
    setCurrentView(next);
  }, []);
  const shoppingState = useShoppingState();
  const recipesState = useRecipesState();
  const tasksState = useTasksState();
  const {
    items,
    setItems,
    recent,
    setRecent,
    recipeRecent,
    setRecipeRecent,
    pantry,
    setPantry,
    purchaseHistory,
    setPurchaseHistory,
  } = shoppingState.data;
  const { openShelves, setOpenShelves, sortMode, setSortMode } = shoppingState.preferences;
  const { pantryDialog, setPantryDialog, itemDialog, setItemDialog, iconDialog, setIconDialog } =
    shoppingState.navigation;
  const { recipes, setRecipes, customCategories, setCustomCategories } = recipesState.data;
  const {
    category,
    setCategory,
    recipeSort,
    setRecipeSort,
    introducedRecipeIds,
    setIntroducedRecipeIds,
    viewedRecipeIds,
    setViewedRecipeIds,
    editorSections,
    setEditorSections,
  } = recipesState.preferences;
  const {
    selectedRecipeId,
    setSelectedRecipeId,
    recipeImageOpen,
    setRecipeImageOpen,
    importDialog,
    setImportDialog,
    shoppingDialog,
    setShoppingDialog,
    categoryDialog,
    setCategoryDialog,
    recipeEditor,
    setRecipeEditor,
    cropSource,
    setCropSource,
    deleteRecipeDialog,
    setDeleteRecipeDialog,
  } = recipesState.navigation;
  const { tasks, setTasks, taskLanes, setTaskLanes } = tasksState.data;
  const { readTaskComments, setReadTaskComments, taskView, setTaskView } = tasksState.preferences;
  const { taskDialog, setTaskDialog, laneDialog, setLaneDialog } = tasksState.navigation;
  const [reminderNow, setReminderNow] = useState(() => Date.now());
  const [ready, setReady] = useState(false);
  const [notificationTaskId, setNotificationTaskId] = useState<number | null>(null);
  const notificationOpenInFlight = useRef(false);
  const [syncDialog, setSyncDialog] = useState(false);
  const [queries, setQueries] = useState({ shopping: "", recipes: "" });

  const toast = useActionToast();
  const { showNotice, setNotice } = toast;
  const identity = useHouseholdIdentity(ready, taskDialog);
  const { commentAuthor } = identity;
  const push = usePushNotifications(ready);
  useEffect(() => {
    if (!ready) return;
    const tick = () => setReminderNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 30_000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ready]);

  useEffect(() => {
    // Defer reading a potentially large legacy snapshot until the loading view has mounted.
    const start = window.setTimeout(() => {
      const ui = readHouseholdUI();
      if (ui.recipeSort) setRecipeSort(ui.recipeSort);
      if (ui.view && ui.view !== "coffee") setView(ui.view);
      if (ui.category !== undefined) setCategory(ui.category);
      if (ui.sortMode) setSortMode(ui.sortMode);
      if (ui.taskView) setTaskView(ui.taskView);
      setIntroducedRecipeIds(ui.introducedRecipeIds);
      setViewedRecipeIds(ui.viewedRecipeIds);
      setReadTaskComments(ui.readTaskComments);
      setQueries(ui.queries);
      setOpenShelves((current) => ({ ...current, ...ui.openShelves }));
      setEditorSections((current) => ({ ...current, ...ui.editorSections }));

      const params = new URLSearchParams(window.location.search);
      const notificationId = params.get("task");
      if (notificationId && /^\d+$/.test(notificationId) && Number.isSafeInteger(Number(notificationId)))
        setNotificationTaskId(Number(notificationId));
      if (params.get("notification_error") === "1")
        setNotice(
          "Die Benachrichtigungsaktion konnte nicht ausgeführt werden. Bitte versuche es in der Aufgabe erneut.",
        );
      const requestedView = params.get("view");
      const symptomId = requestedView === "diary" ? params.get("symptom") : null;
      if (symptomId) setDiarySymptom(symptomId);
      if (requestedView === "tasks" || requestedView === "shopping" || requestedView === "diary")
        setView(requestedView);
      setReady(true);
    }, 0);
    return () => window.clearTimeout(start);
  }, [
    setView,
    setCategory,
    setEditorSections,
    setIntroducedRecipeIds,
    setNotice,
    setOpenShelves,
    setReadTaskComments,
    setRecipeSort,
    setSortMode,
    setTaskView,
    setViewedRecipeIds,
  ]);
  useEffect(() => {
    if (!ready) return;
    const ui = {
      view,
      queries,
      category,
      recipeSort,
      introducedRecipeIds,
      sortMode,
      taskView,
      openShelves,
      editorSections,
      readTaskComments,
      viewedRecipeIds,
    };
    saveHouseholdUI(ui);
  }, [
    ready,
    view,
    queries,
    category,
    recipeSort,
    introducedRecipeIds,
    sortMode,
    taskView,
    openShelves,
    editorSections,
    readTaskComments,
    viewedRecipeIds,
  ]);

  useEffect(() => {
    if (ready) window.scrollTo({ top: 0, behavior: "auto" });
  }, [ready, view]);

  const sharedData: HouseholdData = {
    items,
    recent,
    recipeRecent,
    pantry,
    purchaseHistory,
    recipes,
    customCategories,
    tasks,
    taskLanes,
  };

  const notices = useHouseholdNotices();
  const { acknowledge, visitShopping } = notices;
  const lastNoticeView = useRef<View | null>(null);
  const sync = useHouseholdSync(
    ready,
    sharedData,
    (data) => {
      setItems(data.items as ShoppingItem[]);
      setRecent(data.recent as ShoppingItem[]);
      setRecipeRecent(data.recipeRecent as ShoppingItem[]);
      setPantry(data.pantry as ShoppingItem[]);
      setPurchaseHistory(data.purchaseHistory as PurchaseRecord[]);
      setRecipes(data.recipes as Recipe[]);
      setCustomCategories(data.customCategories as string[]);
      setTasks(data.tasks as HouseholdTask[]);
      setTaskLanes(data.taskLanes as TaskLane[]);
    },
    (before, after) => {
      setRecipes((current) => applyImageReplacements(current, before.recipes, after.recipes) as Recipe[]);
      setTasks((current) => applyTaskImageReplacements(current, before.tasks, after.tasks) as HouseholdTask[]);
    },
    taskDialog || itemDialog || laneDialog || categoryDialog || recipeEditor || shoppingDialog || pantryDialog,
    (base, local, remote, author) => {
      notices.receive(base, local, remote, author);
      if (view === "shopping") notices.markShoppingSeen();
    },
    normalizeLegacyHousehold,
  );
  const active = ready && sync.localReady && !sync.storageIssue;
  useEffect(() => {
    if (!active && !sync.storageIssue) return;
    const url = new URL(window.location.href);
    const params = url.searchParams;
    if (params.get("task") || (params.get("view") === "diary" && params.get("symptom")) || params.has("notification_error"))
      url.search = "";
    else if (params.has(nuzzleRetryParam)) params.delete(nuzzleRetryParam);
    if (url.href !== window.location.href)
      window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(nuzzleStartedEvent));
  }, [active, sync.storageIssue]);

  useEffect(() => {
    if (active && (view === "shopping" || view === "recipes" || view === "tasks")) acknowledge(view);
  }, [active, view, acknowledge]);
  useEffect(() => {
    if (!active) return;
    if (view === "shopping" && lastNoticeView.current !== "shopping") visitShopping();
    lastNoticeView.current = view;
  }, [active, view, visitShopping]);
  const { refresh } = sync;
  useEffect(() => {
    if (active) void refresh();
  }, [active, view, selectedRecipeId, refresh]);

  const detailRefresh = useDetailRefresh(sync.refresh);
  const shopping = useShoppingFeature(shoppingState, {
    query: queries.shopping,
    commentAuthor,
    reminderNow,
    detailRefresh,
    toast,
    notices,
  });
  const recipesFeature = useRecipesFeature(recipesState, {
    query: queries.recipes,
    commentAuthor,
    toast,
    shopping: {
      items,
      pantry,
      openRecipeItemEditor: shopping.openRecipeItemEditor,
      openRecipeProductIcon: shopping.openRecipeProductIcon,
      addRecipeItems: shopping.addRecipeItems,
    },
    onDiaryRecipe: (recipe) => {
      setInitialMeal(recipe);
      setView("diary");
    },
    openShopping: () => setView("shopping"),
  });
  const tasksFeature = useTasksFeature(tasksState, {
    ...identity,
    reminderNow,
    detailRefresh,
    toast,
    openSettings: () => setView("settings"),
    pushDisabled: push.status === "disabled",
  });

  const navigation: AppNavigation = {
    view,
    diaryEditor: view === "diary" && diaryEditor,
    taskView,
    selectedRecipeId,
    recipeImageOpen,
    itemDialog,
    iconDialog,
    taskDialog,
    laneDialog,
    importDialog,
    shoppingDialog,
    recipeEditor,
    categoryDialog,
    pantryDialog,
    syncDialog,
    deleteRecipeDialog,
    cropSource,
  };
  useAppBack(active, navigation, (target) => {
    setDiaryEditor(Boolean(target.diaryEditor));
    setView(target.view as View);
    setTaskView(target.taskView as TaskView);
    setSelectedRecipeId(target.selectedRecipeId);
    setRecipeImageOpen(target.recipeImageOpen);
    setItemDialog(target.itemDialog);
    setIconDialog(target.iconDialog);
    if (taskDialog && !target.taskDialog) tasksFeature.saveTask();
    else setTaskDialog(target.taskDialog);
    setLaneDialog(target.laneDialog);
    if (!target.importDialog && importDialog) recipesFeature.closeImportDialog();
    else setImportDialog(target.importDialog);
    setShoppingDialog(target.shoppingDialog);
    setRecipeEditor(target.recipeEditor);
    setCategoryDialog(target.categoryDialog);
    setPantryDialog(target.pantryDialog);
    setSyncDialog(target.syncDialog);
    setDeleteRecipeDialog(target.deleteRecipeDialog);
    setCropSource(target.cropSource);
  });

  useEffect(() => {
    const handle = (event: MessageEvent) => {
      if (event.data?.type !== "nuzzle-notification-open" || typeof event.data.url !== "string") return;
      const url = new URL(event.data.url, window.location.origin);
      if (url.origin !== window.location.origin) return;
      if (url.searchParams.get("notification_error") === "1")
        setNotice(
          "Die Benachrichtigungsaktion konnte nicht ausgeführt werden. Bitte versuche es in der Aufgabe erneut.",
        );
      if (url.searchParams.get("view") === "diary") {
        setDiarySymptom(url.searchParams.get("symptom"));
        setView("diary");
        return;
      }
      if (url.searchParams.get("view") === "shopping") {
        setView("shopping");
        return;
      }
      const id = url.searchParams.get("task");
      setView("tasks");
      if (id && /^\d+$/.test(id) && Number.isSafeInteger(Number(id))) setNotificationTaskId(Number(id));
    };
    navigator.serviceWorker?.addEventListener("message", handle);
    return () => navigator.serviceWorker?.removeEventListener("message", handle);
  }, [setNotice, setView]);
  useEffect(() => {
    if (
      !active ||
      notificationTaskId === null ||
      notificationOpenInFlight.current ||
      sync.phase === "checking" ||
      sync.phase === "saving" ||
      (sync.phase === "local" && sync.hasSyncBase)
    )
      return;
    notificationOpenInFlight.current = true;
    void (async () => {
      if (taskDialog && !tasksFeature.saveTask()) {
        notificationOpenInFlight.current = false;
        return;
      }
      const latest = await sync.refresh();
      const task = ((latest?.tasks ?? tasks) as HouseholdTask[]).find((entry) => entry.id === notificationTaskId);
      setNotificationTaskId(null);
      if (task) await tasksFeature.openTaskEditor(task);
      else showNotice("Diese Aufgabe ist nicht verfügbar.");
      notificationOpenInFlight.current = false;
    })();
    // The pending notification is consumed once, after synchronization is ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, notificationTaskId, sync.phase, sync.hasSyncBase]);

  const backup = householdBackup(sharedData, sync.restoreLocal, showNotice);

  const query = view === "recipes" ? queries.recipes : queries.shopping;

  if (sync.storageIssue) return <HouseholdRecovery sync={sync} data={sharedData} />;
  if (!active)
    return (
      <main className="app-boot">
        <NuzzleLoadingMark />
        <span role="status" aria-label="Nuzzle wird geladen">Nuzzle</span>
        <div id="nuzzle-startup-retry" className="app-boot-retry" hidden suppressHydrationWarning>
          <a href="" suppressHydrationWarning>Nuzzle neu laden</a>
          <small>Version {appVersion}</small>
        </div>
      </main>
    );

  return (
    <ProductIconContext.Provider value={shopping.productIcons}>
      <main className="app-shell">
        <AppNav
          view={view}
          setView={(next) => {
            if (next === "shopping" || next === "recipes" || next === "tasks") notices.acknowledge(next);
            setView(next);
          }}
          counts={{
            shopping: notices.state.shopping.length,
            recipes: notices.state.recipes.length,
            tasks: notices.state.tasks.length,
          }}
        />
        <section className="main-surface">
          <header className={view === "home" ? "topbar topbar--home" : "topbar"}>
            <button className="wordmark" onClick={() => setView("home")} type="button">
              <span className="wordmark-dot" />
              Nuzzle
            </button>
            {(view === "shopping" || view === "recipes") && (
              <label className="search-box">
                <Search aria-hidden="true" />
                <input
                  aria-label={view === "recipes" ? "Rezepte suchen" : "Einkaufsliste durchsuchen"}
                  placeholder={view === "recipes" ? "Rezepte oder Zutaten suchen" : "Einkaufsliste durchsuchen"}
                  value={query}
                  onChange={(event) => setQueries((current) => ({ ...current, [view]: event.target.value }))}
                />
              </label>
            )}
            <button
              type="button"
              className={`account-button ${!sync.warning && (sync.phase === "synced" || sync.phase === "saving") && (coffeeSync === "synced" || coffeeSync === "saving") ? "is-connected" : "is-disconnected"}`}
              onClick={() => setView("settings")}
              title={`${commentAuthor ?? "Konto"}: ${!sync.warning && (sync.phase === "synced" || sync.phase === "saving") && (coffeeSync === "synced" || coffeeSync === "saving") ? "Sync verbunden" : "Sync nicht verbunden"}`}
              aria-label={`${commentAuthor ?? "Konto"}, ${!sync.warning && (sync.phase === "synced" || sync.phase === "saving") && (coffeeSync === "synced" || coffeeSync === "saving") ? "Sync verbunden" : "Sync nicht verbunden"}. Einstellungen öffnen.`}
            >
              {commentAuthor ? commentAuthor.slice(0, 1).toUpperCase() : <CircleUserRound aria-hidden="true" />}
            </button>
          </header>
          {sync.warning && (
            <div className="sync-warning" role="alert">
              <CircleAlert aria-hidden="true" />
              <span>
                <strong>{sync.requiresLogin ? "Anmeldung erforderlich" : "Synchronisierung unterbrochen"}</strong>
                <br />
                {sync.warning}
              </span>
              <button
                type="button"
                onClick={() => (sync.requiresLogin ? window.location.reload() : setView("settings"))}
              >
                {sync.requiresLogin ? "Anmelden" : "Prüfen"}
              </button>
            </div>
          )}
          {view === "diary" && (
            <DiaryArea
              recipes={recipes}
              initialMeal={initialMeal}
              onInitialMealUsed={() => setInitialMeal(null)}
              onRecipe={(id) => {
                setDiaryEditor(false);
                setView("recipes");
                setSelectedRecipeId(id);
              }}
              editorOpen={diaryEditor}
              setEditorOpen={setDiaryEditor}
              symptomNotice={diarySymptom}
              setSymptomNotice={setDiarySymptom}
              onSettings={() => {
                setDiarySettingsOpen(true);
                setView("settings");
              }}
            />
          )}
          <div hidden={view !== "coffee"}>
            <CoffeeArea settingsTarget={coffeeSettingsTarget} onStatus={setCoffeeSync} onCount={setCoffeeCount} />
          </div>

          {view === "settings" && (
            <SettingsArea
              onHome={() => setView("home")}
              diary={{ open: diarySettingsOpen, onOpenChange: setDiarySettingsOpen }}
              push={push}
              sync={sync}
              backup={backup}
              setCoffeeSettingsTarget={setCoffeeSettingsTarget}
            />
          )}

          {view === "home" && (
            <HomeOverview
              itemCount={items.length}
              recipeCount={recipes.length}
              coffeeCount={coffeeCount}
              tasks={tasks}
              now={reminderNow}
              author={commentAuthor}
              notices={notices.state}
              setView={setView}
              onArticle={() => shopping.openItemEditor()}
              onMeal={() => {
                setInitialMeal("new-meal");
                setView("diary");
              }}
              onTask={() => void tasksFeature.openTaskEditor()}
              onOpenTask={(task) => {
                setView("tasks");
                void tasksFeature.openTaskEditor(task);
              }}
              onCompleteTask={tasksFeature.completeTask}
            />
          )}

          {view === "dashboard3d" && <DashboardArea onSettings={() => setView("settings")} />}
          {view === "shopping" && shopping.surface}
          {view === "recipes" && recipesFeature.surface}
          {view === "tasks" && tasksFeature.surface}

          {view === "shopping" && shopping.addButton}
          {view === "recipes" && recipesFeature.addButton}
          {view === "tasks" && tasksFeature.addButton}
          <ActionToastView
            toast={toast}
            undoPurchase={shopping.undoComplete}
            undoDeletion={shopping.undoDelete}
            undoTask={tasksFeature.restoreTask}
          />
        </section>
        {shopping.dialogs}
        {tasksFeature.dialogs}
        {recipesFeature.editorDialogs}
        {shopping.pantryDialog}
        {recipesFeature.dialogs}
        {tasksFeature.celebration}
        {recipesFeature.celebration}
      </main>
    </ProductIconContext.Provider>
  );
}
