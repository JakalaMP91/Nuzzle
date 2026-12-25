// Standalone Chromium checks. Every request is intercepted, including the initial HTML.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { browserLaunchOptions } from "./browser-options.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const bundle = await build({
  stdin: {
    contents: `
    import Home from "./app/page";
    import { NuzzleThemeProvider } from "./components/nuzzle-theme";
    import { createRoot } from "react-dom/client";
    createRoot(document.getElementById("root")).render(<NuzzleThemeProvider><Home/></NuzzleThemeProvider>);
  `,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  jsx: "automatic",
  write: false,
  loader: { ".css": "empty" },
  define: { "process.env.NODE_ENV": '"production"' },
});
const css = ["app/globals.css", "app/diary.css", "app/diary-history.css"]
  .map(file => readFileSync(file, "utf8").replace(/^@import.*$/gm, "")).join("\n");
const browser = await chromium.launch(browserLaunchOptions());
const origin = "http://localhost";
const sample = {
  items: [{ id: 100, name: "Testartikel", icon: "apple" }],
  recent: [],
  recipeRecent: [],
  pantry: [],
  purchaseHistory: [],
  recipes: [],
  customCategories: [],
  tasks: [],
  taskLanes: [{ id: "open", title: "Offen", color: "#7560df" }],
};
const nav = (page, name) => page.locator(".bottom-nav-scroll button").filter({ hasText: name }).click();
const snapshot = (name) =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open("nuzzle-household", 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction("state").objectStore("state").get("household");
      get.onsuccess = () => {
        const value = get.result;
        resolve(!name || value?.data.items.some((item) => item.name === name) ? value : null);
        db.close();
      };
      get.onerror = () => {
        reject(get.error);
        db.close();
      };
    };
  });
async function scenario(label, setup, run, corrupt = false) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  const errors = [];
  const writes = [];
  let server = { data: sample, revision: 7 };
  try {
    await context.addInitScript(setup, sample);
    if (corrupt) await context.addInitScript(() => localStorage.setItem("nest-local-v1", '{"items":['));
    await context.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/")
        return route.fulfill({
          contentType: "text/html",
          body: `<!doctype html><html lang="de"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script></html>`,
        });
      if (url.pathname === "/app.js")
        return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
      if (url.pathname === "/api/household") {
        if (request.method() === "PUT") {
          const value = request.postDataJSON();
          writes.push(value);
          if (value.revision !== server.revision) return route.fulfill({ status: 409, json: {} });
          server = { revision: server.revision + 1, data: value.data };
        }
        return route.fulfill({ json: server });
      }
      if (url.pathname === "/api/household-activity") {
        const older = url.searchParams.has("before");
        return route.fulfill({ json: older
          ? { entries: [{ day: "2026-01-21", kind: "coffee-edited", count: 1, names: ["Älterer Kaffee"] }], next: null }
          : { entries: [
            { day: "2026-01-22", kind: "shopping-added", count: 1, names: ["Birne"] },
            { day: "2026-01-22", kind: "recipe-rated", count: 1, names: ["Suppe"] },
            { day: "2026-01-22", kind: "task-completed", count: 1, names: ["Vorherige Aufgabe"] },
          ], next: "2026-01-22" },
        });
      }
      if (url.pathname === "/api/diary" && request.method() === "GET") {
        return route.fulfill({ json: {
          person: "PersonB", partner: "PersonA", entries: [], shared: [], partnerShared: [],
          sharingRevision: 0, medicationPresets: [], partnerMedicationPresets: [],
        } });
      }
      if (url.pathname === "/api/coffee") {
        return route.fulfill({ json: { revision: 1, data: { coffees: [], profileNames: [] } } });
      }
      return route.fulfill({ status: 503, json: {} });
    });
    async function open() {
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(origin);
      await page.locator(".app-shell, .household-recovery").waitFor();
      return page;
    }
    await run(await open(), writes, open);
    assert.deepEqual(errors, []);
    console.log("OK", label);
  } finally {
    await context.close();
  }
}

try {
  await scenario(
    "Tagebuchkalender: Monatswischen, Jahreswechsel, Tagesauswahl und Zyklusleiste",
    (data) => localStorage.setItem("nest-local-v1", JSON.stringify(data)),
    async (page) => {
      await page.route("**/api/diary-cycle", route => route.fulfill({ json: {
        person: "PersonB", enabled: true, revision: 1, hasEntries: false, entries: [],
      } }));
      await nav(page, "Tagebuch");
      const calendar = page.getByRole("region", { name: "Monatskalender" });
      const date = calendar.getByLabel("Datum");
      const month = calendar.locator(".dh-nav strong");
      const dayButton = (day, person = "PersonB") => calendar.getByRole("button", {
        name: new RegExp("^" + day.replaceAll(".", "\\.") + ", " + person + ","),
      });
      const cycleButton = day => calendar.getByRole("button", {
        name: new RegExp("^Blutung erfassen · " + day.replaceAll(".", "\\.")),
      });
      const cdp = await page.context().newCDPSession(page);
      async function touchCenter(button) {
        await button.scrollIntoViewIfNeeded();
        const bounds = await button.boundingBox();
        return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      }
      async function swipe(button, distance) {
        const point = await touchCenter(button);
        await cdp.send("Input.synthesizeScrollGesture", {
          ...point, xDistance: distance, speed: 450, gestureSourceType: "touch", preventFling: true,
        });
      }

      await date.fill("2026-01-15");
      await calendar.getByText("Januar 2026", { exact: true }).waitFor();
      await swipe(dayButton("13.01.2026"), 120);
      await calendar.getByText("Dezember 2025", { exact: true }).waitFor();
      assert.equal(await date.inputValue(), "2026-01-15");

      await swipe(cycleButton("18.12.2025"), -120);
      await calendar.getByText("Januar 2026", { exact: true }).waitFor();
      assert.equal(await page.getByRole("dialog").count(), 0);
      assert.equal(await date.inputValue(), "2026-01-15");

      await swipe(dayButton("16.01.2026"), -120);
      await calendar.getByText("Februar 2026", { exact: true }).waitFor();
      assert.equal(await date.inputValue(), "2026-01-15");
      await calendar.getByRole("button", { name: "Vorherigen Monat anzeigen" }).tap();
      await calendar.getByText("Januar 2026", { exact: true }).waitFor();

      await dayButton("20.01.2026").tap();
      assert.equal(await date.inputValue(), "2026-01-20");
      assert.equal(await dayButton("20.01.2026").getAttribute("aria-pressed"), "true");
      const { x, y } = await touchCenter(dayButton("20.01.2026"));
      const scrollBefore = await page.evaluate(() => scrollY);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let step = 1; step <= 5; step++) {
        await page.waitForTimeout(35);
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove", touchPoints: [{ x, y: y - 22 * step }],
        });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForFunction(before => scrollY > before, scrollBefore);
      await page.waitForTimeout(200);
      assert.equal(await month.innerText(), "Januar 2026");
      assert.equal(await date.inputValue(), "2026-01-20");
      await cycleButton("20.01.2026").tap();
      const editor = page.getByRole("dialog", { name: "Blutung erfassen" });
      await editor.waitFor();
      await editor.getByRole("button", { name: "Tagebuch" }).click();
      await editor.waitFor({ state: "hidden" });

      await page.getByRole("button", { name: "Beide", exact: true }).tap();
      await swipe(dayButton("13.01.2026", "PersonA"), 120);
      await calendar.getByText("Dezember 2025", { exact: true }).waitFor();
      assert.equal(await date.inputValue(), "2026-01-20");
      await cdp.detach();
    },
  );
  await scenario(
    "Artikelvorschläge erscheinen beim Tippen und reagieren auf Touch, Tastatur und Fokus",
    (data) => {
      const entry = (id, name) => ({ id, name, icon: "tomato" });
      data.items.push(entry(201, "Tomaten"));
      data.recent = [
        entry(202, "Tomatensaft"), entry(203, "tomaten"), entry(207, "Tomaten-icon"),
      ];
      data.recent[2].iconPreference = true;
      data.recipeRecent = [entry(204, "Tomatenmark")];
      data.pantry = [entry(205, "Tomatensuppe")];
      data.purchaseHistory = [
        { id: "history-dried", checkedAt: Date.now(), item: entry(206, "Tomaten getrocknet") },
        { id: "history-bio", checkedAt: Date.now(), item: entry(208, "Bio-Tomaten") },
      ];
      localStorage.setItem("nest-local-v1", JSON.stringify(data));
    },
    async (page) => {
      await page.setViewportSize({ width: 320, height: 844 });
      await nav(page, "Einkaufen");
      await page.getByRole("button", { name: "Posten hinzufügen" }).tap();
      const sheet = page.getByRole("dialog", { name: "Neuer Einkaufsposten" });
      const name = sheet.getByRole("combobox", { name: "Produkt" });
      const amount = sheet.getByLabel("Menge");
      const list = sheet.getByRole("listbox", { name: "Bekannte Artikel" });
      const options = list.getByRole("option");
      await name.waitFor();
      assert.equal(await list.count(), 0);
      await name.fill("to");
      assert.deepEqual(await options.allTextContents(), [
        "Tomaten", "Tomatensaft", "Tomatenmark", "Tomatensuppe", "Tomaten getrocknet",
      ]);
      const row = await list.boundingBox();
      const field = await name.boundingBox();
      const layout = await options.evaluateAll((buttons) => ({
        viewport: document.documentElement.clientWidth,
        bounds: buttons.map((button) => {
          const { left, right, top } = button.getBoundingClientRect();
          return { left, right, top };
        }),
      }));
      assert.ok(row.y >= field.y + field.height);
      assert.ok(layout.bounds.every((box) =>
        Math.abs(box.top - layout.bounds[0].top) < 1 && box.left >= 0 && box.right <= layout.viewport + 1
      ), JSON.stringify(layout));
      await name.fill("TOMATEN");
      await list.waitFor({ state: "hidden" });
      await name.fill("tom");
      await amount.fill("4");
      await list.waitFor({ state: "hidden" });
      await name.focus();
      await options.first().waitFor();
      await name.fill("");
      await list.waitFor({ state: "hidden" });
      await name.fill("tom");
      await options.getByText("Tomatensaft", { exact: true }).tap();
      assert.equal(await name.inputValue(), "Tomatensaft");
      assert.equal(await amount.inputValue(), "4");
      await list.waitFor({ state: "hidden" });
      await name.fill("tom");
      await name.press("ArrowDown");
      await name.press("ArrowDown");
      assert.equal(await options.nth(1).getAttribute("aria-selected"), "true");
      await name.press("Enter");
      assert.equal(await name.inputValue(), "Tomatensaft");
      await list.waitFor({ state: "hidden" });
      await name.press("Enter");
      await sheet.waitFor({ state: "hidden" });
      await page.waitForFunction(snapshot, "Tomatensaft");
    },
  );
  await scenario(
    "Home mit Berliner Datum, Tagesaufgaben, Schnellaktionen und Verlauf",
    (data) => {
      const now = Date.parse("2026-01-21T23:30:00Z");
      Date.now = () => now;
      const task = { status: "open", assignee: "Gemeinsam" };
      data.tasks = [
        { ...task, id: 501, title: "Altglas wegbringen", dueDate: "2026-01-21" },
        { ...task, id: 502, title: "Kräuter gießen", dueDate: "2026-01-22", dueTime: "18:00" },
        { ...task, id: 503, title: "Morgen geplant", dueDate: "2026-01-23" },
        { ...task, id: 504, title: "Schon erledigt", dueDate: "2026-01-22", done: true },
      ];
      localStorage.setItem("nest-local-v1", JSON.stringify(data));
    },
    async (page) => {
      const home = page.locator(".home-surface");
      const heading = home.getByRole("heading", { name: "Heute", exact: true });
      await heading.waitFor();
      assert.equal(await home.locator(".home-date").getAttribute("datetime"), "2026-01-22");
      assert.deepEqual(await home.locator(".home-task strong").allTextContents(), ["Altglas wegbringen", "Kräuter gießen"]);
      await home.getByText("Seit gestern überfällig").waitFor();
      await home.getByText("Heute um 18:00 Uhr").waitFor();
      await home.getByRole("button", { name: "Kaffee 0 Sorten" }).waitFor();
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const firstTask = await home.locator(".home-due-list").boundingBox();
        const actions = await home.locator(".home-quick").boundingBox();
        assert.ok(firstTask.y + firstTask.height < actions.y && actions.y + actions.height < 550);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await home.getByRole("button", { name: "Altglas wegbringen erledigen" }).click();
      await home.getByText("1 fällig", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Rückgängig" }).click();
      await home.getByText("2 fällig", { exact: true }).waitFor();
      await home.getByRole("button", { name: "Artikel hinzufügen" }).click();
      const article = page.getByRole("dialog", { name: "Neuer Einkaufsposten" });
      await article.getByLabel("Produkt", { exact: true }).fill("Home Testartikel");
      await article.getByRole("button", { name: "Hinzufügen", exact: true }).click();
      await home.getByText("2 offen", { exact: true }).waitFor();
      await home.getByRole("button", { name: "Aufgabe hinzufügen" }).click();
      await page.getByRole("dialog", { name: "Neue Aufgabe" }).waitFor();
      await page.keyboard.press("Escape");
      await home.getByRole("button", { name: "Verlauf" }).click();
      await home.getByText("Vorherige Aufgabe", { exact: true }).waitFor();
      await home.getByRole("button", { name: "Ältere Änderungen" }).click();
      await home.getByText("Älterer Kaffee").waitFor();
      await home.getByRole("button", { name: "Weniger anzeigen" }).click();
      await home.getByText("Älterer Kaffee").waitFor({ state: "detached" });
      await home.getByRole("button", { name: "Mahlzeit hinzufügen" }).click();
      const meal = page.getByRole("dialog", { name: "Mahlzeit erfassen" });
      await meal.getByRole("button", { name: "Mich" }).waitFor();
      assert.equal(await meal.getByRole("button", { name: "Mich" }).getAttribute("aria-pressed"), "true");
      assert.equal(await meal.locator('input[type="datetime-local"]').inputValue(), "2026-01-22T00:30");
      await page.keyboard.press("Escape");
      await nav(page, "Home");
      await home.getByRole("button", { name: "Alle Aufgaben" }).click();
      await page.getByRole("heading", { name: "Aufgaben", exact: true }).waitFor();
      await page.waitForFunction(snapshot, "Home Testartikel");
    },
  );
  await scenario(
    "Start, Einkauf, Rezeptdetails, Aufgaben und Einstellungen",
    () => {},
    async (page, writes, open) => {
      await nav(page, "Einkaufen");
      const other = await open();
      const before = (await page.evaluate(snapshot)).data.items.length;
      await page.locator("[data-shopping-id]").first().click();
      await other
        .locator("[data-shopping-id]")
        .nth(before - 1)
        .waitFor({ state: "detached" });
      await nav(other, "Rezepte");
      await other.locator(".recipe-card-main").first().click();
      await other.locator(".recipe-sheet-scroll").waitFor();
      await other.keyboard.press("Escape");
      await nav(other, "Aufgaben");
      await other.locator(".task-board").waitFor();
      await other.locator(".account-button").click();
      await other.locator(".sync-settings").waitFor();
      let profile = [];
      await other.route("**/api/diary", route => {
        if (route.request().method() === "POST") {
          profile = route.request().postDataJSON().entries.map(entry => ({ ...entry, revision: entry.revision + 1 }));
          return route.fulfill({ json: { ok: true } });
        }
        return route.fulfill({ json: { person: "PersonB", partner: "PersonA", entries: profile, shared: [], partnerShared: [],
          sharingRevision: 0, medicationPresets: [], partnerMedicationPresets: [] } });
      });
      await other.getByText("KI-Modelle", { exact: true }).click();
      const analysis = other.getByLabel(/^Musteranalyse/);
      assert.equal(await analysis.inputValue(), "savant");
      await analysis.selectOption("gemini");
      await other.getByText("Gespeichert.", { exact: true }).waitFor();
      assert.equal(await analysis.inputValue(), "gemini");
      assert.deepEqual(profile[0].data.aiModels, { recipe: "savant", meal: "savant", nutrition: "savant", analysis: "gemini", speech: "direct" });
      assert.equal(await other.getByLabel(/^Sprachaufnahmen/).count(), 0, "Savant always uses Whisper");
      await other.getByLabel(/^Mahlzeiten/).selectOption("gemini");
      await other.getByLabel(/^Sprachaufnahmen/).click();
      await other.waitForFunction(() => [...document.querySelectorAll("label")].some(label => label.textContent.includes("Whisper auf Deutsch") && label.querySelector("input")?.checked));
      assert.equal(profile[0].data.aiModels.speech, "whisper");
      if (process.env.AI_SHOT) await other.screenshot({ path: process.env.AI_SHOT });
      assert.equal((await page.evaluate(snapshot)).data.items.length, before - 1);
      assert.equal(await page.evaluate(() => localStorage.getItem("nest-local-v1")), null);
      assert.equal(await page.evaluate(() => "items" in JSON.parse(localStorage.getItem("nest-ui-v1"))), false);
      assert.equal(writes.length, 0);
    },
  );

  await scenario(
    "Rezeptzutaten übernehmen, Aufgabe bearbeiten und Abschluss zurücknehmen",
    () => {},
    async (page, writes) => {
      await nav(page, "Rezepte");
      await page.locator(".recipe-card-main").first().click();
      await page.locator(".recipe-sheet-footer button").first().click();
      await page.locator(".recipe-shopping-footer button").click();
      await page.waitForFunction(() => document.querySelectorAll("[data-shopping-id]").length > 4);
      await nav(page, "Aufgaben");
      await page.locator(".task-card-main").first().click();
      await page.locator("#task-title").fill("Testaufgabe");
      await page.locator(".task-sheet-footer button").last().click();
      await page.getByRole("button", { name: "Testaufgabe erledigen" }).click();
      await page.getByRole("button", { name: "Rückgängig" }).click();
      await page.getByRole("button", { name: "Testaufgabe erledigen" }).waitFor();
      await page.waitForTimeout(300);
      await page.reload();
      await page.getByRole("button", { name: "Testaufgabe erledigen" }).waitFor();
      assert.ok((await page.evaluate(snapshot)).data.items.length > 4);
      assert.equal(writes.length, 0);
    },
  );

  await scenario(
    "Nach Datenbankverlust keine Wiederverwendung des alten Snapshots",
    (data) => {
      localStorage.setItem("nest-local-v1", JSON.stringify(data));
      localStorage.setItem("nest-sync-v1", JSON.stringify({ revision: 7, data: JSON.stringify(data) }));
      localStorage.setItem("nest-household-idb-v1", "1");
    },
    async (page, writes) => {
      await page.locator(".household-recovery").waitFor();
      assert.equal((await page.evaluate(snapshot)).data, null);
      await page.waitForTimeout(1200);
      assert.equal(writes.length, 0);
    },
  );

  await scenario(
    "Veralteter Tab ohne BroadcastChannel darf Änderungen nicht überschreiben",
    () => {
      window.BroadcastChannel = undefined;
    },
    async (page, writes, open) => {
      await nav(page, "Einkaufen");
      const other = await open();
      await other.getByRole("button", { name: "Posten hinzufügen" }).click();
      await other.locator("#item-name").fill("Zweiter Tab");
      await page.locator("[data-shopping-id]").first().click();
      await page.waitForFunction(() => document.querySelectorAll("[data-shopping-id]").length === 3);
      await page.evaluate(snapshot);
      await other.locator("#item-name").press("Enter");
      await other.getByText("Entwurf herunterladen").waitFor();
      assert.equal((await other.evaluate(snapshot)).data.items.length, 3);
      const download = other.waitForEvent("download");
      await other.getByText("Entwurf herunterladen").click();
      const draft = JSON.parse(readFileSync(await (await download).path(), "utf8"));
      assert.ok(draft.items.some((item) => item.name === "Zweiter Tab"));
      assert.equal(writes.length, 0);
    },
  );

  await scenario(
    "Bei blockiertem IndexedDB ist ein erneuter Start möglich",
    () => {
      const original = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...args) {
        if (name === "nuzzle-household" && !window.allowStorage) throw new DOMException("blocked", "SecurityError");
        return original.call(this, name, ...args);
      };
    },
    async (page, writes) => {
      await page.locator(".household-recovery").waitFor();
      await page.evaluate(() => {
        window.allowStorage = true;
      });
      await page.getByText("Erneut versuchen").click();
      await page.locator(".app-shell").waitFor();
      assert.equal(writes.length, 0);
    },
  );

  await scenario(
    "Migration und Speichern mit vorhandener Revision",
    (data) => {
      localStorage.setItem("nest-local-v1", JSON.stringify({ ...data, ui: { view: "shopping" } }));
      localStorage.setItem("nest-sync-v1", JSON.stringify({ revision: 7, data: JSON.stringify(data) }));
    },
    async (page, writes) => {
      await page.getByText("Testartikel", { exact: true }).first().waitFor();
      await page.waitForTimeout(1200);
      assert.equal(writes.length, 0);
      const saved = page.waitForResponse((response) => response.request().method() === "PUT");
      await page.locator("[data-shopping-id]").first().click();
      await saved;
      await page.waitForFunction(async () => {
        const db = await new Promise((resolve) => {
          const r = indexedDB.open("nuzzle-household");
          r.onsuccess = () => resolve(r.result);
        });
        const get = db.transaction("state").objectStore("state").get("household");
        const state = await new Promise((resolve) => {
          get.onsuccess = () => resolve(get.result);
        });
        db.close();
        return state.base?.revision === 8;
      });
      assert.equal(writes.length, 1);
      assert.equal(writes[0].data.items.length, 0);
      assert.equal(writes[0].revision, 7);
      await page.reload();
      await page.locator(".app-shell").waitFor();
      assert.equal((await page.evaluate(snapshot)).data.items.length, 0);
      assert.equal(await page.locator("[data-shopping-id]").count(), 0);
    },
  );

  for (const broken of [true, false]) {
    await scenario(
      broken ? "Defekter Stand und Cloud-Wiederherstellung" : "Fehlender Stand und JSON-Wiederherstellung",
      (data) => {
        localStorage.setItem("nest-sync-v1", JSON.stringify({ revision: 7, data: JSON.stringify(data) }));
      },
      async (page, writes) => {
        await page.locator(".household-recovery").waitFor();
        await page.waitForTimeout(1200);
        assert.equal(writes.length, 0);
        if (broken) await page.getByText("Gemeinsame Daten laden").click();
        else {
          page.once("dialog", (dialog) => dialog.accept());
          await page
            .locator('input[type="file"]')
            .setInputFiles({
              name: "test.json",
              mimeType: "application/json",
              buffer: Buffer.from(JSON.stringify(sample)),
            });
        }
        await page.locator(".app-shell").waitFor();
        const state = await page.evaluate(snapshot);
        assert.deepEqual(state.data, sample);
        assert.equal(state.base?.revision, broken ? 7 : undefined);
        await page.waitForTimeout(1200);
        assert.equal(writes.length, 0);
      },
      broken,
    );
  }

  await scenario(
    "Volles localStorage und abgebrochene IndexedDB-Transaktion",
    () => {
      Storage.prototype.setItem = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
    },
    async (page, writes) => {
      await nav(page, "Einkaufen");
      const before = await page.evaluate(snapshot);
      await page.evaluate(() => {
        const original = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name === "state") {
            IDBObjectStore.prototype.put = original;
            throw new DOMException("full", "QuotaExceededError");
          }
          return original.apply(this, args);
        };
      });
      await page.locator("[data-shopping-id]").first().click();
      await page.getByText("Entwurf herunterladen").waitFor();
      assert.equal((await page.evaluate(snapshot)).version, before.version);
      await page.getByText("Erneut versuchen").click();
      await page.locator(".app-shell").waitFor();
      assert.equal((await page.evaluate(snapshot)).data.items.length, before.data.items.length - 1);
      assert.equal(writes.length, 0);
    },
  );
} finally {
  await browser.close();
}
