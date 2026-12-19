import test from "node:test";
import assert from "node:assert/strict";
import { restorePushDevice } from "./push-restore.ts";
test("Vorhandene Browseranmeldung wird ohne lokalen Merker wiederhergestellt", async () => {
 let registered=0; assert.equal(await restorePushDevice("granted",async()=>({id:1}),async()=>{registered++}),"enabled"); assert.equal(registered,1);
});
test("Fehlende Berechtigung oder Subscription wird ohne erneute Berechtigungsabfrage erkannt", async () => {
 let called=false; assert.equal(await restorePushDevice("denied",async()=>{called=true;return null},async()=>{}),"disabled"); assert.equal(called,false);
 assert.equal(await restorePushDevice("granted",async()=>null,async()=>{throw Error("unexpected")}),"disabled");
});
test("Vorübergehender Serverfehler wird nicht als deaktiviertes Gerät interpretiert", async () => {
 await assert.rejects(restorePushDevice("granted",async()=>({id:1}),async()=>{throw new TypeError("network")}),TypeError);
});
test("Verlorene Anmeldung wird nur bei aktiviertem Push und erteilter Berechtigung erneuert", async () => {
  const created = {id:2};
  const saved = [];
  const register = async subscription => { saved.push(subscription); };
  const missing = async () => null;
  assert.equal(await restorePushDevice("granted", missing, register, true, async () => created), "enabled");
  const unexpected = async () => { throw new Error("Registrierung nicht erwartet"); };
  assert.equal(await restorePushDevice("granted", unexpected, register, false, unexpected), "disabled");
  assert.equal(await restorePushDevice("granted", missing, register, undefined, unexpected), "disabled");
  assert.equal(await restorePushDevice("denied", unexpected, register, true, unexpected), "disabled");
  assert.deepEqual(saved, [created]);
});
