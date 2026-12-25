import test from "node:test";
import assert from "node:assert/strict";
import { handleHomeAssistantStates } from "./home-assistant.ts";

const config = { HA_ENABLED: "true", HA_URL: "http://ha.internal", HA_TRUSTED_ORIGIN: "http://ha.internal", HA_TOKEN: "synthetic-token", HA_ALLOWED_ENTITIES: "sensor.example" };
const signedIn = async () => "user@example.com";
const request = () => new Request("https://app.example/api/home-assistant/states");
const withBinding = (fetch) => ({ ...config, HA_VPC: { fetch } });

test("unauthenticated requests are rejected before contacting Home Assistant", async () => {
  let calls = 0;
  const response = await handleHomeAssistantStates(request(), withBinding(async () => { calls++; }), async () => null);
  assert.equal(response.status, 401);
  assert.equal(calls, 0);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("missing VPC binding fails closed without public fetch", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("public fetch forbidden"); };
  try {
    const response = await handleHomeAssistantStates(request(), { ...config, HA_URL: "https://ha.internal" }, signedIn);
    assert.equal(response.status, 503);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test("VPC binding reads only configured entity state with authenticated GET", async () => {
  const calls = [];
  const response = await handleHomeAssistantStates(request(), withBinding(async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json({ entity_id: "sensor.example", state: "on", attributes: { secret: "private" } });
  }), signedIn);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { states: [{ entity_id: "sensor.example", state: "on" }] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "http://ha.internal/api/states/sensor.example");
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.redirect, "manual");
  assert.equal(calls[0].init.headers.Authorization, "Bearer synthetic-token");
});

test("disabled or invalid configuration never makes VPC requests", async () => {
  for (const override of [
    { HA_ENABLED: undefined }, { HA_TOKEN: "" }, { HA_ALLOWED_ENTITIES: "" },
    { HA_ALLOWED_ENTITIES: "sensor.example,../bad" }, { HA_ALLOWED_ENTITIES: "sensor.example,sensor.example" },
    { HA_URL: "ftp://ha.internal" }, { HA_URL: "http://user:pass@ha.internal" }, { HA_URL: "http://other.internal" }, { HA_TRUSTED_ORIGIN: undefined },
    { HA_URL: "http://ha.internal/prefix" }, { HA_URL: "http://ha.internal?x=y" }, { HA_VPC: {} },
  ]) {
    let calls = 0;
    const response = await handleHomeAssistantStates(request(), { ...withBinding(async () => { calls++; }), ...override }, signedIn);
    assert.equal(response.status, 503);
    assert.equal(calls, 0);
  }
});

test("upstream failures, redirects, and malformed or mismatched data fail closed", async () => {
  for (const fetch of [
    async () => new Response(null, { status: 302, headers: { Location: "https://other.example" } }),
    async () => new Response(null, { status: 401 }),
    async () => { throw new Error("secret"); },
    async () => Response.json({ entity_id: "sensor.other", state: "on" }),
    async () => Response.json({ entity_id: "sensor.example", state: 42 }),
  ]) {
    const response = await handleHomeAssistantStates(request(), withBinding(fetch), signedIn);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(JSON.stringify(await response.json()).includes("secret"), false);
  }
});

test("ignores client supplied entity selection", async () => {
  const urls = [];
  const response = await handleHomeAssistantStates(new Request("https://app.example/api/home-assistant/states?entity_id=sensor.other"), withBinding(async (url) => {
    urls.push(String(url));
    return Response.json({ entity_id: "sensor.example", state: "unknown" });
  }), signedIn);
  assert.equal(response.status, 200);
  assert.deepEqual(urls, ["http://ha.internal/api/states/sensor.example"]);
});

test('exposes dimming capability only from validated light modes or legacy brightness support', async () => {
 for (const [attributes, canDim] of [
  [{supported_color_modes:['brightness']}, true], [{supported_color_modes:['color_temp']}, true],
  [{supported_color_modes:['onoff']}, false], [{supported_color_modes:['onoff'],supported_features:1}, false],
  [{supported_color_modes:['invalid'],supported_features:1}, false], [{supported_features:1}, true],
  [{supported_features:2}, false], [{brightness:100}, false], [{supported_features:'1'}, false],
 ]) {
  const response=await handleHomeAssistantStates(request(), { ...config, HA_ALLOWED_ENTITIES:'light.example', HA_VPC:{fetch:async()=>Response.json({entity_id:'light.example',state:'off',attributes})} }, signedIn);
  assert.equal((await response.json()).states[0].can_dim === true, canDim, JSON.stringify(attributes));
 }
});

test('marks only configured lights controllable for configured identity', async () => {
 const response=await handleHomeAssistantStates(request(), { ...config, HA_ALLOWED_ENTITIES:'light.example', HA_CONTROL_LIGHTS:'light.example', HA_CONTROL_USERS:'user@example.com', HA_VPC:{fetch:async()=>Response.json({entity_id:'light.example',state:'on'})} }, signedIn);
 assert.deepEqual(await response.json(),{states:[{entity_id:'light.example',state:'on',controllable:true}]});
});


test('one missing device is reported as unavailable without hiding the others', async () => {
 const response=await handleHomeAssistantStates(request(), {...config,HA_ALLOWED_ENTITIES:'sensor.example,switch.gone',HA_VPC:{fetch:async url=>url.endsWith('gone')?new Response(null,{status:404}):Response.json({entity_id:'sensor.example',state:'on'})}}, signedIn);
 assert.deepEqual(await response.json(),{states:[{entity_id:'sensor.example',state:'on'},{entity_id:'switch.gone',state:'unavailable'}]});
});
