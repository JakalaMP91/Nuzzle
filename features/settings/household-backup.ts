import { syncLog } from "@/lib/sync-log";
import { householdKeys, parseHouseholdData, type HouseholdData } from "@/lib/household-data";
import { imageIdFromPath, isEmbeddedImage } from "@/lib/household-images";
import type { Recipe } from "@/features/recipes/model";
import type { HouseholdTask } from "@/features/tasks/model";

export async function readBackup(file: File) {
  if (file.size > 50_000_000) throw new Error("Die Sicherung ist größer als 50 MB.");
  const raw = JSON.parse(await file.text());
  const data = parseHouseholdData(Object.fromEntries(householdKeys.map((key) => [key, raw?.[key]])), 50_000_000);
  if (!data) throw new Error("Ungültige Sicherung");
  return data;
}

export function householdBackup(
  sharedData: HouseholdData,
  restoreLocal: (data: HouseholdData) => Promise<void>,
  showNotice: (message: string) => void,
) {
  const recipes = sharedData.recipes as Recipe[];
  const tasks = sharedData.tasks as HouseholdTask[];
  function downloadSyncLog() {
    try {
      const log = syncLog.snapshot();
      const blob = new Blob(
        [JSON.stringify({ format: "nest-sync-log-v1", exportedAt: new Date().toISOString(), ...log }, null, 2)],
        { type: "application/json" },
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "nuzzle-sync-protokoll.json";
      link.click();
      URL.revokeObjectURL(url);
      if (!log.persistent) showNotice("Das Protokoll konnte nicht dauerhaft auf diesem Gerät gespeichert werden.");
    } catch {
      showNotice("Das Sync-Protokoll konnte nicht heruntergeladen werden.");
    }
  }
  async function downloadLocalBackup() {
    try {
      const portableRecipes = [];
      for (const recipe of recipes) {
        if (!imageIdFromPath(recipe.image)) {
          portableRecipes.push(recipe);
          continue;
        }
        const response = await fetch(recipe.image!, { credentials: "same-origin", cache: "no-store" });
        if (!response.ok) throw new Error("Ein Rezeptbild konnte nicht geladen werden.");
        const imageBlob = await response.blob();
        const content = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Ein Rezeptbild konnte nicht gelesen werden."));
          reader.readAsDataURL(imageBlob);
        });
        portableRecipes.push({ ...recipe, image: content });
      }
      const portableTasks = await Promise.all(
        tasks.map(async (task) => ({
          ...task,
          images: await Promise.all(
            (task.images ?? []).map(async (image) => {
              if (!imageIdFromPath(image)) return image;
              const response = await fetch(image, { credentials: "same-origin", cache: "no-store" });
              if (!response.ok) throw new Error("Ein Aufgabenbild konnte nicht geladen werden.");
              const blob = await response.blob();
              return new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(new Error("Bild konnte nicht gelesen werden."));
                reader.readAsDataURL(blob);
              });
            }),
          ),
        })),
      );
      const blob = new Blob(
        [
          JSON.stringify(
            { ...sharedData, recipes: portableRecipes, tasks: portableTasks, exportedAt: new Date().toISOString() },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "nuzzle-sicherung.json";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      showNotice("Sicherung nicht erstellt: Ein Bild ist nicht erreichbar.");
    }
  }
  async function loadLocalBackup(file?: File) {
    if (!file) return;
    if (file.size > 50_000_000) {
      showNotice("Die Sicherung ist größer als 50 MB.");
      return;
    }
    try {
      const data = await readBackup(file);
      if (
        !window.confirm(
          "Daten aus dieser Sicherung auf diesem Gerät laden? Die bisherigen lokalen Daten werden vorher gesichert.",
        )
      )
        return;
      const restoredRecipes = [];
      for (const entry of data.recipes as Recipe[]) {
        if (!isEmbeddedImage(entry.image)) {
          restoredRecipes.push(entry);
          continue;
        }
        const response = await fetch("/api/household-image", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: entry.image }),
        });
        if (!response.ok) throw new Error("Ein Bild konnte nicht übernommen werden.");
        const result = (await response.json()) as { path?: string };
        if (!imageIdFromPath(result.path)) throw new Error("Ungültige Bildantwort.");
        restoredRecipes.push({ ...entry, image: result.path });
      }
      data.recipes = restoredRecipes;
      data.tasks = await Promise.all(
        (data.tasks as HouseholdTask[]).map(async (task) => ({
          ...task,
          images: await Promise.all(
            (task.images ?? []).map(async (image) => {
              if (!isEmbeddedImage(image)) return image;
              const response = await fetch("/api/household-image", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content: image }),
              });
              if (!response.ok) throw new Error("Ein Bild konnte nicht übernommen werden.");
              const result = (await response.json()) as { path?: string };
              if (!imageIdFromPath(result.path)) throw new Error("Ungültige Bildantwort.");
              return result.path!;
            }),
          ),
        })),
      );
      if (!parseHouseholdData(data)) throw new Error("Die Haushaltsdaten sind zu groß.");
      await restoreLocal(data);
      showNotice("Sicherung geladen. Du kannst sie jetzt gemeinsam speichern.");
    } catch {
      showNotice("Sicherung konnte nicht geladen werden. Die bisherigen Daten bleiben erhalten.");
    }
  }

  return { downloadSyncLog, downloadLocalBackup, loadLocalBackup };
}
