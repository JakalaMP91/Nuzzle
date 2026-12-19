import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
test("Service Worker zeigt Push auch ohne Diagnosespeicher", async () => {
 const handlers={}, shown=[]; const self={addEventListener:(name,fn)=>handlers[name]=fn,registration:{showNotification:async(title,options)=>shown.push({title,options})}};
 const context={self,indexedDB:{open(){throw new Error("blocked")}},setTimeout,clearTimeout,Promise,URL,Date};
 vm.runInNewContext(readFileSync(new URL("../public/sw.js",import.meta.url),"utf8"),context);
 let pending; handlers.push({data:{json:()=>({title:"Privat",body:"Inhalt",tag:"nest-test"})},waitUntil:p=>pending=p});
 await pending; assert.equal(shown.length,1); assert.equal(shown[0].title,"Privat");
});

test("Service Worker erfasst Anzeigefehler mit gleicher Kennung ohne Fehlermeldung", async () => {
 const handlers={}, events=[];
 const db={transaction(){const tx={objectStore(){return {add(entry){events.push(entry)},count(){const request={}; queueMicrotask(()=>{request.result=events.length;request.onsuccess();tx.oncomplete()});return request}}}};return tx},close(){}};
 const indexedDB={open(){const request={};queueMicrotask(()=>{request.result=db;request.onsuccess()});return request}};
 const self={addEventListener:(name,fn)=>handlers[name]=fn,registration:{showNotification(){const e=new Error("sensitive content");e.name="NotAllowedError";throw e}}};
 const context={self,indexedDB,setTimeout,clearTimeout,Promise,URL,Date,Notification:{permission:"denied"}};
 vm.runInNewContext(readFileSync(new URL("../public/sw.js",import.meta.url),"utf8"),context);
 let pending; const attemptId="a".repeat(64); handlers.push({data:{json:()=>({tag:"nest-task-1",attemptId})},waitUntil:p=>pending=p});await pending;
 const received=events.find(x=>x.event==="push_received"), failed=events.find(x=>x.event==="notification_failed");
 assert.equal(received.attemptId,attemptId);assert.equal(failed.attemptId,attemptId);assert.equal(failed.errorName,"NotAllowedError");assert.equal(failed.errorCategory,"permission");assert.equal(failed.permission,"denied");assert.equal(JSON.stringify(events).includes("sensitive content"),false);
});

test("Fällige Push-Nachricht bietet Aktionen und Klick öffnet die Aufgabe", async () => {
 const handlers={}, shown=[], messages=[];
 const self={location:{origin:"https://nest.example"},addEventListener:(n,fn)=>handlers[n]=fn,registration:{showNotification:async(t,o)=>shown.push(o)},clients:{matchAll:async()=>[{url:"https://nest.example/",postMessage:m=>messages.push(m),focus:async()=>{}}]}};
 vm.runInNewContext(readFileSync(new URL("../public/sw.js",import.meta.url),"utf8"),{self,indexedDB:{open(){throw Error()}},setTimeout,clearTimeout,Promise,URL,Date});
 let pending; handlers.push({data:{json:()=>({tag:"nest-task-5",taskId:5,occurrence:"2026-11-18|",actions:true})},waitUntil:p=>pending=p}); await pending;
 assert.deepEqual(Array.from(shown[0].actions, x=>x.action),["complete","snooze"]);
 handlers.notificationclick({action:"",notification:{data:shown[0].data,close(){}},waitUntil:p=>pending=p}); await pending;
 assert.equal(messages[0].url,"/?view=tasks&task=5");
});


test("Schlummern sendet direkt eine Aktion und zeigt eine stille Bestätigung", async () => {
 const handlers={},shown=[],sent=[],opened=[];
 const self={addEventListener:(n,fn)=>handlers[n]=fn,registration:{showNotification:async(t,o)=>shown.push(o),pushManager:{getSubscription:async()=>({endpoint:"https://example.com/device"})}},clients:{matchAll:async()=>{opened.push(true);return []}}};
 vm.runInNewContext(readFileSync(new URL("../public/sw.js",import.meta.url),"utf8"),{self,fetch:async (_url,opts)=>{sent.push(JSON.parse(opts.body));return {ok:true,redirected:false,headers:{get:()=>"application/json"}}},setTimeout,clearTimeout,Promise,URL,Date});
 const data={taskId:77,occurrence:"||daily"};
 const click=async action=>{let pending;handlers.notificationclick({action,notification:{data,body:"Aufgabe",close(){assert.fail("Aktionsmeldung wurde geschlossen")}},waitUntil:p=>pending=p});await pending};
 await click("snooze");assert.equal(sent.length,1);assert.equal(sent[0].action,"task-snooze");assert.equal(sent[0].taskId,77);assert.equal(sent[0].minutes,undefined);
 assert.equal(shown.length,1);assert.equal(shown[0].silent,true);assert.equal(shown[0].actions,undefined);assert.equal(opened.length,0);
 for(const action of ["snooze-more","snooze-15","snooze-60","snooze-1440"]) {await click(action);assert.equal(sent.at(-1).action,"task-snooze");assert.equal(sent.at(-1).minutes,undefined);}
 assert.equal(shown.length,5);assert.equal(opened.length,0);
});

test("Push-Aktionen führen im Erfolgs- und Fehlerfall keine Navigation aus", async () => {
  const handlers = {}, shown = [], sent = [], opened = [];
  let success = false;
  const self = {
    location: { origin: "https://nest.example" },
    addEventListener: (name, handler) => { handlers[name] = handler; },
    registration: {
      showNotification: async (title, options) => { shown.push({ title, options }); },
      pushManager: { getSubscription: async () => ({ endpoint: "https://example.com/device" }) },
    },
    clients: { matchAll: async () => [], openWindow: async url => { opened.push(url); } },
  };
  const fetch = async (_url, options) => {
    sent.push(JSON.parse(options.body));
    if (!success) throw new Error("offline");
    return new Response("{}", { headers: { "content-type": "application/json" } });
  };
  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), { self, fetch, URL });
  let closed = 0;
  const notification = { title: "Aufgabe", body: "Testaufgabe", tag: "nest-task-5", data: { taskId: 5, occurrence: "2026-12-04|" }, close() { closed++; } };
  function click(action, clicked = notification) {
    let pending;
    handlers.notificationclick({ action, notification: clicked, waitUntil: promise => { pending = promise; } });
    return pending;
  }

  await click("complete");
  assert.equal(sent[0].action, "task-complete");
  assert.equal(closed, 0);
  assert.equal(opened.length, 0);
  assert.equal(shown[0].options.tag, notification.tag);
  assert.equal(shown[0].options.silent, true);
  await click("", { ...notification, data: shown[0].options.data });
  assert.equal(opened[0], "https://nest.example/?view=tasks&task=5&notification_error=1");

  success = true;
  await click("complete", { ...notification, data: shown[0].options.data });
  assert.equal(sent[1].action, "task-complete");
  assert.equal(closed, 1);
  assert.equal(opened.length, 1);
  assert.equal(shown.length, 2);
  assert.equal(shown[1].title, "Aufgabe erledigt");
  assert.equal(shown[1].options.tag, notification.tag);
  assert.equal(shown[1].options.body, "Testaufgabe");
  assert.equal(shown[1].options.actions, undefined);
  assert.equal(shown[1].options.silent, true);
  await click("", { ...notification, data: shown[1].options.data });
  assert.equal(opened[1], "https://nest.example/?view=tasks&task=5");
  await click("unknown");
  assert.equal(opened.length, 2);
  assert.equal(sent.length, 2);
});

test("Der Worker lässt alle Namen im Medikamentenhinweis stehen", async () => {
  const handlers = {}, shown = [];
  const self = { addEventListener: (name, handler) => { handlers[name] = handler; },
    registration: { showNotification: async (_title, options) => { shown.push(options); } } };
  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"),
    { self, indexedDB: { open() { throw new Error("blocked"); } }, setTimeout, clearTimeout, Promise, URL, Date });
  const body = "Testname ".repeat(50) + "\nLetztes Medikament";
  let pending;
  handlers.push({ data: { json: () => ({ medication: true, url: "/?view=diary", body }) }, waitUntil: promise => { pending = promise; } });
  await pending;
  assert.equal(shown[0].body, body);
  assert.equal(shown[0].data.url, "/?view=diary");
});
