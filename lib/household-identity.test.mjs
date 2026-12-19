import test from "node:test";
import assert from "node:assert/strict";
import { commentAuthorForEmail, createIdentityService } from "./household-identity.ts";

const config = JSON.stringify({ "first@example.com": "PersonB", "second@example.com": "PersonA", "alias@example.com": "PersonA" });
test("Kommentarnamen werden ausschließlich konfigurierten Konten zugeordnet", () => {
  assert.equal(commentAuthorForEmail(" First@Example.com ", config), "PersonB");
  assert.equal(commentAuthorForEmail("alias@example.com", config), "PersonA");
  assert.equal(commentAuthorForEmail("unknown@example.com", config), null);
  for (const value of [undefined, "{", "[]", JSON.stringify({"first@example.com":"unbekannt"}), JSON.stringify({"first@example.com":"PersonB","FIRST@example.com":"PersonA"})]) assert.equal(commentAuthorForEmail("first@example.com", value), null);
});
test("Identität erfordert Prüfung und liefert keine Mailadresse", async () => {
  const request = new Request("https://nest.example/api/household-identity");
  assert.equal((await createIdentityService(async () => null, () => config)(request)).status, 401);
  const response = await createIdentityService(async () => "first@example.com", () => config)(request);
  assert.deepEqual(await response.json(), { author: "PersonB" });
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});
