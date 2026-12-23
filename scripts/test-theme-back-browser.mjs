// Focused hydration and history regression checks with synthetic data only.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright";
import { createRequire } from "node:module";
import { runInThisContext } from "node:vm";
import { browserLaunchOptions } from "./browser-options.mjs";

const bundle = await build({
  stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
    import React, { useState } from "react";
    import { hydrateRoot } from "react-dom/client";
    import { NuzzleThemeProvider, NuzzleThemeSettings } from "./components/nuzzle-theme";
    import { useAppBack } from "./lib/use-app-back";
    function Test() {
      const [view, setView] = useState("home");
      const [version, setVersion] = useState(0);
      const snapshot = { view, taskView: "board", selectedRecipeId: null, recipeImageOpen: false, itemDialog: false, iconDialog: false, taskDialog: false, laneDialog: false, importDialog: false, shoppingDialog: false, recipeEditor: false, categoryDialog: false, pantryDialog: false, syncDialog: false, deleteRecipeDialog: false, cropSource: null };
      useAppBack(true, snapshot, target => { window.restoredBy = version; setView(target.view); });
      return <><NuzzleThemeSettings/><p id="view">{view}</p><button id="open" onClick={() => setView("recipes")}>Open</button><button id="refresh" onClick={() => setVersion(v => v + 1)}>Refresh callback</button></>;
    }
    hydrateRoot(document.getElementById("root"), <NuzzleThemeProvider><Test/></NuzzleThemeProvider>, { onRecoverableError: e => { window.hydrationError = String(e); } });
  ` }, bundle: true, jsx: "automatic", write: false, define: { "process.env.NODE_ENV": '"development"' },
});
// Render the server tree with the same components, rather than approximating HTML.
const server = await build({ stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
  import React from "react"; import { renderToString } from "react-dom/server";
  import { NuzzleThemeProvider, NuzzleThemeSettings } from "./components/nuzzle-theme";
  export default renderToString(<NuzzleThemeProvider><><NuzzleThemeSettings/><p id="view">home</p><button id="open">Open</button><button id="refresh">Refresh callback</button></></NuzzleThemeProvider>);
` }, bundle: true, jsx: "automatic", write: false, platform: "node", format: "cjs", packages: "external" });
const serverModule = { exports: {} };
runInThisContext(`(function(require, module, exports) { ${server.outputFiles[0].text}\n})`)(createRequire(import.meta.url), serverModule, serverModule.exports);
const html = serverModule.exports.default;
const executablePath = process.env.BROWSER_EXECUTABLE_PATH;
const browser = await chromium.launch({ ...browserLaunchOptions(), ...(executablePath ? { executablePath } : {}) });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("nuzzle-theme-v1", "coral"));
  await page.route("**/*", route => route.request().url().endsWith("/app.js")
    ? route.fulfill({ contentType: "application/javascript", body: bundle.outputFiles[0].text })
    : route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><meta charset="utf-8"><div id="root">${html}</div><script src="/app.js"></script>` }));
  await page.goto("http://localhost/");
  await page.waitForFunction(() => document.documentElement.dataset.nuzzleTheme === "coral");
  assert.equal(await page.evaluate(() => localStorage.getItem("nuzzle-theme-v1")), "coral");
  assert.equal(await page.locator('button:has-text("Nuzzle Koralle")').getAttribute("aria-pressed"), "true");
  assert.equal(await page.evaluate(() => window.hydrationError), undefined);
  await page.locator('button:has-text("Nuzzle Grün")').click();
  await page.waitForFunction(() => document.documentElement.dataset.nuzzleTheme === "green" && localStorage.getItem("nuzzle-theme-v1") === "green");
  await page.locator("#open").click();
  await page.locator("#refresh").click();
  await page.goBack();
  await page.waitForFunction(() => document.querySelector("#view").textContent === "home");
  assert.equal(await page.evaluate(() => window.restoredBy), 1);
  assert.deepEqual(errors, []);
  console.log("Hydration, stored theme, back navigation and fresh callback passed.");
} finally { await browser.close(); }
