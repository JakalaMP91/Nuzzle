import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { diaryOccasions, runDiaryPush } from "./diary-reminders.ts";
import { parseDiaryEntry } from "./diary-model.ts";

const rule = {id:"r1",person:"PersonB",at:"2026-03-01T10:00",revision:1,data:{mode:"daily",time:"20:00"}};
const config = {NEST_COMMENT_AUTHORS:'{"a@example.invalid":"PersonB","b@example.invalid":"PersonA"}',
  NEST_VAPID_PUBLIC_KEY:"test",NEST_VAPID_PRIVATE_KEY:"test",NEST_VAPID_SUBJECT:"test"};
const date = value => Date.parse(value);
test("Ruhezeit, Berliner Sommerzeitlücke, Pause und verschobener Tageshinweis", () => {
  const quiet = {...rule,data:{mode:"daily",time:"23:00",quietStart:"22:00",quietEnd:"07:00"}};
  assert.deepEqual(diaryOccasions(quiet,[],date("2026-12-01T23:15+01:00")),[]);
  assert.equal(diaryOccasions(quiet,[],date("2026-12-02T07:00+01:00")).length,1);
  assert.deepEqual(diaryOccasions(quiet,[],date("2026-12-02T09:00+01:00")),[]);
  const spring = {...rule,data:{mode:"daily",time:"02:25"}};
  assert.equal(diaryOccasions(spring,[],date("2026-03-29T03:00+02:00")).length,1);
  const snooze = {...rule,data:{...rule.data,snoozeUntil:"2026-12-02T20:45"}};
  assert.deepEqual(diaryOccasions(snooze,[],date("2026-12-02T20:30+01:00")),[]);
  assert.equal(diaryOccasions(snooze,[],date("2026-12-02T20:45+01:00")).length,1);
  assert.deepEqual(diaryOccasions({...snooze,data:{...snooze.data,paused:true}},[],date("2026-12-02T20:45+01:00")),[]);
});

test("Abstand ab Mahlzeit über Mitternacht für die richtige Person", () => {
  const setting = {...rule,data:{mode:"afterMeal",delayMinutes:90}};
  const meal = {id:"m1",person:"PersonB",at:"2026-12-01T23:00",revision:1};
  const meals = [meal,{...meal,id:"m2",person:"PersonA"}];
  assert.deepEqual(diaryOccasions(setting,meals,date("2026-12-02T00:29+01:00")),[]);
  const events = diaryOccasions(setting,meals,date("2026-12-02T00:30+01:00"));
  assert.equal(events.length,1);
  assert.equal(events[0].meal.id,"m1");
});

function setup(t, withMigration = true) {
  const sql = new DatabaseSync(":memory:"); t.after(()=>sql.close());
  for (const name of ["0002_task_push","0004_push_diagnostics",...(withMigration?["0007_diary"]:[])])
    sql.exec(readFileSync(new URL("../drizzle/"+name+".sql",import.meta.url),"utf8"));
  function prepare(query, values = []) {
    const statement = () => sql.prepare(query);
    const args = /\?\d/.test(query) ? [Object.fromEntries(values.map((value,i)=>[String(i+1),value]))] : values;
    return {bind:(...v)=>prepare(query,v),first:async()=>statement().get(...args) ?? null,
      run:async()=>statement().run(...args),all:async()=>({results:statement().all(...args)})};
  }
  function device(person,id) {
    const endpoint = "https://fcm.googleapis.com/fcm/send/"+id;
    const sub = {endpoint,keys:{auth:Buffer.alloc(16).toString("base64url"),p256dh:Buffer.alloc(65).toString("base64url")}};
    sql.prepare("INSERT INTO push_subscription(endpoint,author,subscription,created_at,updated_at) VALUES (?,?,?,1,1)").run(endpoint,person,JSON.stringify(sub));
  }
  function reminder(id, mode, { title = "Privater Name", person = "PersonB", data = {} } = {}) {
    sql.prepare("INSERT INTO diary_entry(id,person,kind,at,title,data,revision,created_by) VALUES (?,?,'reminder',?,?,?,1,?)")
      .run(id,person,rule.at,title,JSON.stringify({...rule.data,mode,...data}),person);
  }
  function symptom(id, at, person, data = { ongoing: true }) {
    sql.prepare("INSERT INTO diary_entry(id,person,kind,at,title,data,revision,created_by) VALUES (?,?,'symptom',?,'Privates Symptom',?,1,?)")
      .run(id,person,at,JSON.stringify(data),person);
  }
  function profile(person, data) {
    sql.prepare("INSERT INTO diary_entry(id,person,kind,at,title,data,revision,created_by) VALUES (?,?,'profile',?,'Profil',?,1,?)")
      .run("profile-" + person, person, rule.at, JSON.stringify(data), person);
  }
  return {db:{prepare},sql,device,reminder,symptom,profile};
}

test("gleichzeitige Cronläufe, personenbezogenes Tageslimit, Medikamentenhinweis und mehrere Geräte", async t => {
  const api=setup(t); api.device("PersonB","A"); api.device("PersonB","B"); api.device("PersonA","C");
  for (const id of ["1","2","3","4"]) api.reminder(id,"daily");
  api.reminder("5","medication");
  const now=date("2026-12-01T20:00+01:00"), sent=[];
  const deps={db:api.db,config,now,send:async(sub,message)=>{sent.push({sub,message});return 201;}};
  await Promise.all([runDiaryPush(deps),runDiaryPush(deps)]);
  await runDiaryPush({...deps,now:now+60_000});
  assert.equal(sent.length,8);
  assert.ok(sent.every(({sub,message})=>!sub.endpoint.endsWith("/C") && message.url==="/?view=diary" && /^notice:[a-f0-9]{64}$/.test(message.tag)));
  assert.deepEqual(sent.filter(({message})=>message.medication).map(({message})=>message.body),["Privater Name","Privater Name"]);
  assert.ok(sent.filter(({message})=>!message.medication).every(({message})=>!JSON.stringify(message).includes("Privater Name")));
  assert.equal(api.sql.prepare("SELECT count(*) n FROM diary_push_event WHERE counts_toward_limit=1").get().n,3);
  assert.equal(api.sql.prepare("SELECT count(*) n FROM diary_push_event WHERE counts_toward_limit=0").get().n,1);
});

test("Versandfehler nach Lease erneut versuchen, ohne Migration und bei mehrdeutiger Zuordnung still bleiben", async t => {
  const api=setup(t); api.device("PersonB","A"); api.reminder("1","daily");
  let attempts=0; const now=date("2026-12-01T20:00+01:00");
  const deps={db:api.db,config,now,send:async()=>++attempts===1?503:201};
  await runDiaryPush({...deps,db:setup(t,false).db});
  await runDiaryPush({...deps,config:{...config,NEST_COMMENT_AUTHORS:'{"a":"PersonB"," A ":"PersonA"}'}});
  assert.equal(attempts,0);
  await runDiaryPush(deps); await runDiaryPush({...deps,now:now+60_000});
  assert.equal(attempts,1);
  await runDiaryPush({...deps,now:now+16*60_000});
  assert.equal(attempts,2);
});

test("Vorlagen für jede Mahlzeit erinnern einmal je Zeitfenster und nur das zugeordnete Konto", async t => {
  const api=setup(t);
  api.device("PersonB","A"); api.device("PersonA","B");
  const presets = [
    { id:"meal",name:"Privater Name",dose:"1",unit:"g",when:"everyMeal",relation:"before",remindFrom:"2026-12-01T10:00" },
    { id:"lunch",name:"Zweiter Name",dose:"2",unit:"g",when:"lunch",relation:"with",remindFrom:"2026-12-01T10:00" },
  ];
  api.sql.prepare("INSERT INTO diary_entry(id,person,kind,at,title,data,revision,created_by) VALUES ('profile','PersonA','profile',?,'Profil',?,1,'PersonA')")
    .run("2026-12-01T10:00",JSON.stringify({medicationPresets:presets}));
  const sent=[];
  const dependencies = {db:api.db,config:{...config,NEST_COMMENT_AUTHORS:'{"a@example.invalid":"PersonB","b@example.invalid":"PersonA","alias@example.invalid":"PersonA"}'},
    send:async(sub,message)=>{sent.push({sub,message});return 201;}};
  for (const at of ["11:59","12:00","12:01","16:59","17:00","17:15"]) await runDiaryPush({...dependencies,now:date("2026-12-01T"+at+"+01:00")});
  for (const at of ["05:59","06:00","06:05"]) await runDiaryPush({...dependencies,now:date("2026-12-02T"+at+"+01:00")});
  assert.equal(sent.length,3);
  assert.ok(sent.every(({sub})=>sub.endpoint.endsWith("/B")));
  assert.deepEqual(sent.map(({message})=>message.body),["Privater Name\nZweiter Name","Privater Name","Privater Name"]);
  assert.equal(api.sql.prepare("SELECT count(*) n FROM diary_push_event WHERE counts_toward_limit=0").get().n,3);
});

test("gleichzeitig fällige Medikamente erscheinen pro Konto in einer Nachricht und werden nur einmal versandt", async t => {
  const api = setup(t);
  api.device("PersonB", "A"); api.device("PersonA", "B");
  api.reminder("a", "medication", { title: "Testmedikament Alpha", data: { time: "12:00" } });
  api.reminder("b", "medication", { title: "Testmedikament Beta", data: { time: "12:00" } });
  api.reminder("c", "medication", { title: "Pausiert", data: { time: "12:00", paused: true } });
  api.reminder("d", "medication", { title: "Anderes Konto", person: "PersonA", data: { time: "12:00" } });
  const medicationPresets = [{ id: "p", name: "Testmedikament Gamma", dose: "1", unit: "Stk", when: "lunch", relation: "with", remindFrom: "2026-03-01T10:00" }];
  api.profile("PersonB", { medicationPresets });
  const sent = [];
  const now = date("2026-12-01T12:00+01:00");
  const dependencies = { db: api.db, config, now, send: async (sub, message) => { sent.push({ sub, message }); return 201; } };
  await Promise.all([runDiaryPush(dependencies), runDiaryPush(dependencies)]);
  await runDiaryPush({ ...dependencies, now: now + 60_000 });
  assert.equal(sent.length, 2);
  const own = sent.find(({ sub }) => sub.endpoint.endsWith("/A")).message;
  assert.equal(own.title, "Medikamentenerinnerung");
  assert.deepEqual(own.body.split("\n"), ["Testmedikament Alpha", "Testmedikament Beta", "Testmedikament Gamma"]);
  assert.equal(sent.find(({ sub }) => sub.endpoint.endsWith("/B")).message.body, "Anderes Konto");
});

test("lange Sammelhinweise bleiben innerhalb der Web-Push-Grenze und behalten alle Namen", async t => {
  const api = setup(t);
  api.device("PersonB", "A");
  const names = [1, 2, 3].map(n => n + "医".repeat(499));
  names.forEach((title, i) => api.reminder(String(i), "medication", { title }));
  const sent = [];
  await runDiaryPush({ db: api.db, config, now: date("2026-12-01T20:00+01:00"),
    send: async (_sub, message) => { sent.push(message); return 201; } });
  assert.equal(sent.length, 2);
  assert.ok(sent.every(message => Buffer.byteLength(JSON.stringify(message)) <= 3993));
  assert.equal(new Set(sent.map(message => message.tag)).size, 2);
  assert.deepEqual(sent.flatMap(message => message.body.split("\n")), names);
});

test("Medikamentenvorlagen ohne festen Zeitpunkt lösen keinen Mahlzeiten-Push aus", async t => {
  const api = setup(t);
  api.device("PersonA","B");
  const medicationPresets = [{ id:"manual",name:"Vorlage",dose:"1",unit:"Stk",when:"manual",remindFrom:"2026-12-01T10:00" }];
  api.sql.prepare("INSERT INTO diary_entry(id,person,kind,at,title,data,revision,created_by) VALUES ('profile','PersonA','profile',?,'Profil',?,1,'PersonA')")
    .run("2026-12-01T10:00",JSON.stringify({medicationPresets}));
  const sent = [];
  await runDiaryPush({db:api.db,config,now:date("2026-12-01T12:05+01:00"),send:async (...message)=>{sent.push(message);return 201;}});
  assert.deepEqual(sent,[]);
  assert.equal(api.sql.prepare("SELECT count(*) n FROM diary_push_event").get().n,0);
});

test("Standard erinnert nach sechs Stunden und abends nur bis zur Beendigung", async t => {
  const api = setup(t);
  api.device("PersonB", "A"); api.device("PersonA", "B");
  api.symptom("active", "2026-12-01T10:00", "PersonB");
  api.symptom("ended", "2026-12-01T10:00", "PersonA", { ongoing: false });
  const sent = [];
  const send = async (sub, message) => { sent.push({ sub, message }); return 201; };
  const run = now => runDiaryPush({ db: api.db, config, send, now: date(now) });
  await run("2026-12-01T15:59+01:00");
  assert.equal(sent.length, 0);
  await Promise.all([run("2026-12-01T16:00+01:00"), run("2026-12-01T16:00+01:00")]);
  assert.equal(sent.length, 1);
  await run("2026-12-01T21:00+01:00");
  await run("2026-12-02T21:00+01:00");
  assert.equal(sent.length, 3);
  assert.ok(sent.every(({ sub, message }) => sub.endpoint.endsWith("/A") && message.url === "/?view=diary&symptom=active" &&
    message.body === "Dauert dein eingetragenes Symptom noch an?" && !JSON.stringify(message).includes("Privates Symptom")));
  api.sql.prepare("UPDATE diary_entry SET data='{\"ongoing\":false}', revision=2 WHERE id='active'").run();
  await run("2026-12-03T21:00+01:00");
  assert.equal(sent.length, 3);
});

test("Dauer und Abendzeit sind unabhängig einstellbar", async t => {
  const api = setup(t);
  api.device("PersonB", "A"); api.device("PersonA", "B");
  api.profile("PersonB", { symptomReminders: { afterEnabled: true, afterHours: 2, eveningEnabled: false, eveningTime: "21:00" } });
  api.profile("PersonA", { symptomReminders: { afterEnabled: false, afterHours: 6, eveningEnabled: true, eveningTime: "22:30" } });
  api.symptom("date-only", "2026-12-01T00:00", "PersonB", { ongoing: true, dateOnly: true, ongoingSince: date("2026-12-01T13:00+01:00") });
  api.symptom("evening", "2026-12-01T09:00", "PersonA");
  const sent = [];
  for (const [at, expected] of [["14:59", 0], ["15:00", 1], ["19:00", 1], ["21:00", 1], ["22:29", 1], ["22:30", 2]]) {
    await runDiaryPush({ db: api.db, config, now: date("2026-12-01T" + at + "+01:00"),
      send: async (sub, message) => { sent.push({ sub, message }); return 201; } });
    assert.equal(sent.length, expected);
  }
  assert.deepEqual(sent.map(({ sub }) => sub.endpoint.slice(-1)), ["A", "B"]);
  assert.deepEqual(sent.map(({ message }) => message.url), ["/?view=diary&symptom=date-only", "/?view=diary&symptom=evening"]);
});

test("gleichzeitige Dauer- und Abenderinnerung ergeben nur eine Nachricht", async t => {
  const api = setup(t);
  api.device("PersonB", "A");
  api.symptom("same", "2026-12-01T15:00", "PersonB");
  let attempts = 0;
  await runDiaryPush({ db: api.db, config, now: date("2026-12-01T21:00+01:00"),
    send: async () => { attempts++; return 201; } });
  assert.equal(attempts, 1);
  assert.equal(api.sql.prepare("SELECT count(*) n FROM push_delivery WHERE sent=1").get().n, 2);
});

test("Profilvalidierung und ältere Clients beim Beenden eines Symptoms", () => {
  const entry = { id: "p", person: "PersonB", kind: "profile", at: rule.at, title: "Profil", revision: 1 };
  const schedule = { afterEnabled: true, afterHours: 6, eveningEnabled: false, eveningTime: "21:00" };
  assert.ok(parseDiaryEntry({ ...entry, data: { symptomReminders: schedule } }));
  assert.equal(parseDiaryEntry({ ...entry, data: { symptomReminders: { ...schedule, afterHours: 0 } } }), null);
  assert.equal(parseDiaryEntry({ ...entry, data: { symptomReminders: { ...schedule, eveningTime: "24:00" } } }), null);
  const ended = parseDiaryEntry({ ...entry, kind: "symptom", data: { severity: 3, ongoing: false, ongoingSince: 1000 } });
  assert.equal(ended?.data.ongoingSince, undefined);
  assert.equal(ended?.data.ongoing, false);
});

test("Push-Klick öffnet das Tagebuch oder das ausgewählte Symptom",async()=>{
  const handlers={},shown=[],messages=[];
  const self={location:{origin:"https://nest.example"},addEventListener:(name,fn)=>handlers[name]=fn,
    registration:{showNotification:async(_title,opts)=>shown.push(opts)},clients:{matchAll:async()=>[
      {url:"https://nest.example/",postMessage:message=>messages.push(message),focus:async()=>{}}]}};
  vm.runInNewContext(readFileSync(new URL("../public/sw.js",import.meta.url),"utf8"),
    {self,indexedDB:{open(){throw Error()}},setTimeout,clearTimeout,Promise,URL,Date});
  let pending;
  handlers.push({data:{json:()=>({title:"Nuzzle",url:"/?view=diary",tag:"notice:123"})},waitUntil:p=>pending=p}); await pending;
  handlers.notificationclick({action:"",notification:{data:shown[0].data,close(){}},waitUntil:p=>pending=p}); await pending;
  assert.equal(messages[0].url,"/?view=diary");
  handlers.push({data:{json:()=>({title:"Symptomerinnerung",url:"/?view=diary&symptom=test%3A1",tag:"notice:456"})},waitUntil:p=>pending=p}); await pending;
  handlers.notificationclick({action:"",notification:{data:shown[1].data,close(){}},waitUntil:p=>pending=p}); await pending;
  assert.equal(messages[1].url,"/?view=diary&symptom=test%3A1");
});
