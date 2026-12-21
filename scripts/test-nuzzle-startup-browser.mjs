// Test the actual server-rendered production start with a local, empty D1 database.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { browserLaunchOptions } from "./browser-options.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { Miniflare } = createRequire(require.resolve("wrangler/package.json"))("miniflare");
const config = JSON.parse(readFileSync("dist/server/wrangler.json", "utf8"));
const server = resolve("dist/server");
const main = join(server, config.main);
const otherModules = readdirSync(server, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && /\.m?js$/.test(entry.name) && !entry.parentPath.startsWith(join(server, ".wrangler")))
  .map(entry => join(entry.parentPath, entry.name))
  .filter(path => path !== main);
const worker = new Miniflare({
  name: "nuzzle-startup-test",
  modulesRoot: server,
  modules: [main, ...otherModules].map(path => ({ path, type: "ESModule" })),
  compatibilityDate: config.compatibility_date,
  compatibilityFlags: config.compatibility_flags,
  d1Databases: { DB: "nuzzle-startup-test" },
  assets: { directory: "dist/client", workerName: "nuzzle-startup-test", routerConfig: { has_user_worker: true } },
});
let browser;
try {
  const origin = (await worker.ready).origin;
  const response = await fetch(origin);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/);

  browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
  });
  await context.addInitScript(() => {
    window.nuzzleVisible = true;
    Object.defineProperty(document, "visibilityState", { get: () => window.nuzzleVisible ? "visible" : "hidden" });
    const add = window.addEventListener;
    window.addEventListener = function (type, ...args) {
      if (type === "nuzzle:started") window.nuzzleGuardRegistered = true;
      return add.call(this, type, ...args);
    };
  });
  const page = await context.newPage();
  await page.clock.install();
  const urls = [];
  let blocked = true;
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (request.isNavigationRequest()) urls.push(url);
    if (blocked && request.resourceType() === "stylesheet") return new Promise(() => {});
    if (blocked && request.resourceType() === "script") return route.abort();
    return route.continue();
  });
  const target = origin + "/?view=diary&symptom=startup-test";
  await page.goto(target, { waitUntil: "commit" });
  await page.waitForFunction(() => window.nuzzleGuardRegistered === true);
  await page.evaluate(() => { window.nuzzleVisible = false; });
  await page.clock.fastForward(16000);
  assert.equal(urls.length, 1, "Kein Reload im Hintergrund");
  await Promise.all([
    page.waitForEvent("framenavigated"),
    page.evaluate(() => {
      window.nuzzleVisible = true;
      document.dispatchEvent(new Event("visibilitychange"));
    }),
  ]);
  assert.equal(urls.length, 2);
  assert(urls[1].searchParams.has("__nuzzle_retry"), "Frischer Abruf statt erneutem Start aus einem alten Dokument");
  assert.equal(urls[1].searchParams.get("symptom"), "startup-test");
  await page.waitForFunction(() => window.nuzzleGuardRegistered === true);
  await page.clock.fastForward(16000);
  const retry = page.getByRole("link", { name: "Nuzzle neu laden" });
  await retry.waitFor();
  assert.equal(urls.length, 2, "Keine automatische Reload-Schleife");
  assert.equal(await page.locator(".app-boot").evaluate((node) => getComputedStyle(node).display), "flex");
  assert.match(await page.locator("#nuzzle-startup-retry").innerText(), /Version \d+\.\d+\.\d+/);
  console.log("OK dauerhaft blockiertes CSS: automatischer Neuversuch im Vordergrund und sichtbarer Wiederholungslink");

  blocked = false;
  const bounds = await retry.boundingBox();
  assert(bounds && bounds.width > 0 && bounds.height > 0);
  await Promise.all([
    page.waitForEvent("framenavigated"),
    page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2),
  ]);
  await page.locator(".app-shell").waitFor();
  await page.waitForFunction(() => !window.location.search && sessionStorage.getItem("nuzzle-startup-retried") === null);
  assert.equal(urls[2].searchParams.get("symptom"), "startup-test");
  await page.clock.fastForward(16000);
  await page.evaluate(() => {
    document.dispatchEvent(new Event("resume"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert.equal(urls.length, 3, "Eine benutzbare App bleibt offen");
  console.log("OK manuelle Wiederherstellung, Benachrichtigungsparameter erhalten, normaler Vordergrundwechsel");

  const offline = await context.newPage();
  await offline.addInitScript(() => {
    window.nuzzleOnline = false;
    Object.defineProperty(navigator, "onLine", { get: () => window.nuzzleOnline });
  });
  await offline.clock.install();
  let offlineNavigations = 0;
  await offline.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (request.isNavigationRequest()) offlineNavigations++;
    if (offlineNavigations === 1 && request.resourceType() === "stylesheet") return new Promise(() => {});
    if (offlineNavigations === 1 && request.resourceType() === "script") return route.abort();
    return route.continue();
  });
  await offline.goto(origin, { waitUntil: "commit" });
  await offline.waitForFunction(() => window.nuzzleGuardRegistered === true);
  await offline.clock.fastForward(16000);
  await offline.getByRole("link", { name: "Nuzzle neu laden" }).waitFor();
  assert.equal(offlineNavigations, 1, "Kein Neuversuch ohne Verbindung");
  await Promise.all([
    offline.waitForEvent("framenavigated"),
    offline.evaluate(() => {
      window.nuzzleOnline = true;
      window.dispatchEvent(new Event("online"));
    }),
  ]);
  await offline.locator(".app-shell").waitFor();
  await offline.waitForFunction(() => !window.location.search && sessionStorage.getItem("nuzzle-startup-retried") === null);
  assert.equal(offlineNavigations, 2);
  console.log("OK nach einem blockierten Offline-Start wird bei zurückkehrender Verbindung einmal neu geladen");
} finally {
  await browser?.close();
  await worker.dispose();
}
