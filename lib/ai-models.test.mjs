import test from "node:test";
import assert from "node:assert/strict";
import { aiModels, readAiModels, validAiModels } from "./ai-models.ts";
import { askSavant } from "./ai-savant.ts";
import { transcribeGerman } from "./ai-speech.ts";
import { handleDiaryAssist } from "./diary-assist-service.ts";

const all = model => ({ recipe: model, meal: model, nutrition: model, analysis: model, speech: "direct" });
const answer = value => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });
function run(body, overrides = {}, value = { dishes: [{ title: "Reis", ingredients: [] }] }) {
  const requests = [];
  const post = handleDiaryAssist(new Request("https://nuzzle.example/api/diary-assist", { method: "POST", body: JSON.stringify(body) }), {
    sameOrigin: () => true, identify: async () => "PersonB", snapshot: async () => { throw new Error("nicht nötig"); },
    key: "gemini", savantKey: "savant", models: async () => all("savant"), transcribe: async () => "Reis mit Paprika",
    send: async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body), headers: options.headers });
      return url.includes("subq.ai") ? answer(value) : Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] });
    }, ...overrides,
  });
  return { post, requests };
}
const text = { mode: "capture", source: "Beschreibung", text: "Reis" };
const voice = { mode: "capture", source: "Sprache", text: "", audio: "UklGRiQAAABXQVZF" };

test("Modellauswahl: Standard ist Savant, unbekannte Werte werden abgelehnt", async () => {
  assert.deepEqual(aiModels(undefined), all("savant"));
  assert.equal(aiModels({ meal: "gemini" }).meal, "gemini");
  for (const value of [{ meal: "gpt" }, { fremd: "savant" }, [], "savant", { meal: "toString" }, { speech: "gemini" }]) assert.equal(validAiModels(value), false);
  const db = row => ({ prepare: () => ({ bind: () => ({ first: async () => row }) }) });
  assert.equal((await readAiModels(db({ data: JSON.stringify({ aiModels: { analysis: "gemini" } }) }), "PersonB")).analysis, "gemini");
  assert.deepEqual(await readAiModels(db(null), "PersonB"), all("savant"));
  await assert.rejects(readAiModels(undefined, "PersonB"));
});

test("Savant erhält Text und Fotos in Reihenfolge mit festem Modell und wenig Nachdenken", async () => {
  const image = { mimeType: "image/jpeg", data: "AAAA" };
  const { post, requests } = run({ mode: "capture", source: "Foto", text: "ohne Zwiebeln", images: [image] });
  assert.equal((await post).status, 200);
  assert.equal(requests.length, 1);
  const { url, body, headers } = requests[0];
  assert.equal(url, "https://api.subq.ai/v1/chat/completions");
  assert.equal(headers.Authorization, "Bearer savant");
  assert.equal(body.model, "subq-savant-1.5");
  assert.equal(body.reasoning_effort, "low");
  assert.equal("temperature" in body, false);
  assert.deepEqual(body.messages[1].content, [
    { type: "text", text: 'Gemeinsame Beschreibung zur Mahlzeit: "ohne Zwiebeln"' }, { type: "text", text: "Foto 1" },
    { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } },
  ]);
});

test("jede Funktion folgt der eigenen Auswahl, Links bleiben bei Gemini", async () => {
  const host = async (...args) => { const { post, requests } = run(...args); await post; return new URL(requests[0].url).hostname; };
  const gemini = "generativelanguage.googleapis.com";
  assert.equal(await host(text), "api.subq.ai");
  assert.equal(await host(text, { models: async () => ({ ...all("savant"), meal: "gemini" }) }), gemini);
  assert.equal(await host({ mode: "nutrition", ingredients: [{ name: "Reis" }] }, { models: async () => ({ ...all("savant"), nutrition: "gemini" }) }), gemini);
  assert.equal(await host({ mode: "capture", source: "Link", text: "https://rezepte.example/essen" }), gemini);
  assert.equal(await host(text, { savantKey: undefined }), gemini);
});

test("Sprache wird erst mitgeschrieben, Savant erhält nur den Text", async () => {
  const { post, requests } = run(voice);
  assert.equal((await post).status, 200);
  assert.deepEqual(requests[0].body.messages[1].content, [{ type: "text", text: "Reis mit Paprika" }]);
  assert.deepEqual(await (await run({ mode: "transcribe", audio: voice.audio }).post).json(), { text: "Reis mit Paprika" });
  const silent = run(voice, { transcribe: async () => "" });
  assert.equal((await silent.post).status, 422);
  assert.equal(silent.requests.length, 0);
  const native = run(voice, { transcribe: undefined });
  await native.post;
  assert.equal(native.requests[0].body.contents[0].parts[0].inlineData.mimeType, "audio/wav");
});

test("Whisper lässt sich auch vor Gemini setzen", async () => {
  const models = async () => ({ ...all("gemini"), speech: "whisper" });
  for (const savantKey of ["savant", undefined]) {
    const { post, requests } = run(voice, { models, savantKey });
    assert.equal((await post).status, 200);
    assert.equal(new URL(requests[0].url).hostname, "generativelanguage.googleapis.com");
    assert.deepEqual(requests[0].body.contents[0].parts, [{ text: "Reis mit Paprika" }]);
  }
  const direct = run(voice, { models: async () => all("gemini") });
  await direct.post;
  assert.equal(direct.requests[0].body.contents[0].parts[0].inlineData.data, voice.audio);
});

test("Fehler wechseln den Anbieter nicht und eine unlesbare Auswahl sendet nichts", async () => {
  const unread = run(text, { models: async () => { throw new Error(); } });
  assert.equal((await unread.post).status, 503);
  assert.equal(unread.requests.length, 0);
  for (const status of [402, 500]) {
    const urls = [];
    const { post } = run(text, { send: async url => { urls.push(url); return new Response("{}", { status }); } });
    const response = await post;
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /auf Gemini wechseln/);
    assert.equal(urls.length, 1);
  }
});

test("PDF wird ohne Speicherung beim Anbieter hochgeladen und immer wieder gelöscht", async () => {
  for (const final of [200, 500]) {
    const calls = [];
    let asked = 0;
    const response = await askSavant({ key: "k", signal: AbortSignal.timeout(5000), parts: [{ inlineData: { mimeType: "application/pdf", data: btoa("%PDF") } }],
      send: async (url, options = {}) => {
        calls.push(`${options.method ?? "GET"} ${new URL(url).pathname}`);
        if (url.endsWith("/files")) return Response.json({ id: "file_1", status: "uploaded" });
        if (url.endsWith("/file_1")) return Response.json({ id: "file_1", status: "processed" });
        const [part] = JSON.parse(options.body).messages[1].content;
        if (!asked++) { assert.equal(part.file.file_data, btoa("%PDF")); return Response.json({ error: { code: "document_source_unsupported" } }, { status: 400 }); }
        assert.deepEqual(part.file, { file_id: "file_1" });
        return final === 200 ? answer({ title: "Rezept" }) : new Response(null, { status: final });
      } });
    assert.equal(response.status, final);
    assert.deepEqual(calls, ["POST /v1/chat/completions", "POST /v1/files", "GET /v1/files/file_1", "POST /v1/chat/completions", "DELETE /v1/files/file_1"]);
  }
});

test("Spracherkennung ist fest auf Deutsch gestellt", async () => {
  let call;
  const ai = { run: async (model, input) => { call = { model, input }; return { text: " Zwei Scheiben Brot " }; } };
  assert.equal(await transcribeGerman(ai, "AAAA"), "Zwei Scheiben Brot");
  assert.equal(call.model, "@cf/openai/whisper-large-v3-turbo");
  assert.equal(call.input.language, "de");
  assert.equal(await transcribeGerman({ run: async () => ({}) }, "AAAA"), "");
});
