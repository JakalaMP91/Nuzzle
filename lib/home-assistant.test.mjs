import test from "node:test";
import assert from "node:assert/strict";

const module = await import("./home-assistant.ts").catch(() => ({}));

test("unauthenticated requests are rejected before contacting Home Assistant", async () => {
  assert.equal(typeof module.handleHomeAssistantStates, "function", "states handler must exist");
  let calls = 0;
  const response = await module.handleHomeAssistantStates(new Request("https://app.example/api/home-assistant/states"), {}, async () => null, async () => { calls++; });
  assert.equal(response.status, 401);
  assert.equal(calls, 0);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

const config = { HA_ENABLED: "true", HA_URL: "https://ha.example", HA_TOKEN: "synthetic-token", HA_ALLOWED_ENTITIES: "sensor.example" };
const signedIn = async () => "user@example.com";
const request = () => new Request("https://app.example/api/home-assistant/states");

test("returns only configured entity state, without upstream attributes", async () => {
  const calls = [];
  const response = await module.handleHomeAssistantStates(request(), config, signedIn, async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json({ entity_id: "sensor.example", state: "on", attributes: { secret: "private" } });
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { states: [{ entity_id: "sensor.example", state: "on" }] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://ha.example/api/states/sensor.example");
  assert.equal(calls[0].init.redirect, "manual");
  assert.equal(calls[0].init.headers.Authorization, "Bearer synthetic-token");
});

test("disabled or invalid configuration never makes upstream requests", async () => {
  for (const override of [
    { HA_ENABLED: undefined }, { HA_TOKEN: "" }, { HA_ALLOWED_ENTITIES: "" },
    { HA_ALLOWED_ENTITIES: "sensor.example,../bad" }, { HA_ALLOWED_ENTITIES: "sensor.example,sensor.example" },
    { HA_URL: "http://ha.example" }, { HA_URL: "https://user:pass@ha.example" },
    { HA_URL: "https://ha.example/prefix" }, { HA_URL: "https://ha.example?x=y" },
  ]) {
    let calls = 0;
    const response = await module.handleHomeAssistantStates(request(), { ...config, ...override }, signedIn, async () => { calls++; });
    assert.equal(response.status, 503);
    assert.equal(calls, 0);
  }
});

test("upstream failures and malformed or mismatched data fail closed", async () => {
  for (const fetcher of [
    async () => new Response(null, { status: 302, headers: { Location: "https://other.example" } }),
    async () => new Response(null, { status: 401 }),
    async () => { throw new Error("secret"); },
    async () => Response.json({ entity_id: "sensor.other", state: "on" }),
    async () => Response.json({ entity_id: "sensor.example", state: 42 }),
  ]) {
    const response = await module.handleHomeAssistantStates(request(), config, signedIn, fetcher);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(JSON.stringify(await response.json()).includes("secret"), false);
  }
});

test("ignores client supplied entity selection", async () => {
  const urls = [];
  const response = await module.handleHomeAssistantStates(new Request("https://app.example/api/home-assistant/states?entity_id=sensor.other"), config, signedIn, async (url) => {
    urls.push(String(url));
    return Response.json({ entity_id: "sensor.example", state: "unknown" });
  });
  assert.equal(response.status, 200);
  assert.deepEqual(urls, ["https://ha.example/api/states/sensor.example"]);
});
