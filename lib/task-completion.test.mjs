import test from "node:test";
import assert from "node:assert/strict";
import { completeTask } from "./task-completion.ts";
test("Wiederholung zählt Berliner Kalendertage ab Erledigung auch über Sommerzeit", () => {
 const task = { dueDate:"2026-03-01", dueTime:"12:00", recurrence:{count:2,unit:"weeks"}, subtasks:[{id:"1",title:"A",done:true}] };
 const next = completeTask(task, Date.parse("2026-03-22T10:30:00Z"), "PersonB");
 assert.equal(next.dueDate,"2026-04-05"); assert.equal(next.dueTime,"11:30"); assert.equal(next.subtasks[0].done,false); assert.equal(task.subtasks[0].done,true);
});
test("Einmalige Aufgaben werden archiviert", () => { const task=completeTask({},0,"PersonB"); assert.equal(task.done,true); assert.equal(task.completedBy,"PersonB"); });

test("Nicht existente Uhrzeit beim Wechsel auf Sommerzeit wird vorgerückt", () => {
 const next=completeTask({dueTime:"02:30",recurrence:{count:1,unit:"weeks"}},Date.parse("2026-03-22T01:30:00Z"));
 assert.equal(next.dueDate,"2026-03-29"); assert.equal(next.dueTime,"03:00");
});

test("Drei Durchläufe enden nach der dritten Erledigung", () => {
 const initial={dueDate:"2026-11-18",recurrence:{count:2,unit:"weeks",total:3},subtasks:[{id:"a",title:"Laken",done:true}]};
 const first=completeTask(initial,Date.parse("2026-11-18T10:00:00Z"),"PersonB");
 assert.equal(first.done,false); assert.equal(first.recurrence.completed,1); assert.equal(first.dueDate,"2026-12-02");
 const second=completeTask(first,Date.parse("2026-12-02T10:00:00Z"),"PersonB");
 assert.equal(second.done,false); assert.equal(second.recurrence.completed,2); assert.equal(second.dueDate,"2026-12-16");
 const third=completeTask({...second,subtasks:[{id:"a",title:"Laken",done:true}]},Date.parse("2026-12-16T10:00:00Z"),"PersonB");
 assert.equal(third.done,true); assert.equal(third.recurrence.completed,3); assert.equal(third.dueDate,"2026-12-16"); assert.equal(third.subtasks[0].done,true);
 assert.equal(initial.recurrence.completed,undefined);
});
test("Ein Durchlauf wird direkt archiviert, ohne Begrenzung läuft die Reihe weiter", () => {
 const task={recurrence:{count:1,unit:"days",total:1}};
 assert.equal(completeTask(task,0).done,true);
 const unlimited=completeTask({recurrence:{count:1,unit:"days",completed:100}},0);
 assert.equal(unlimited.done,false); assert.equal(unlimited.recurrence.completed,101);
});


test("Monatswiederholungen begrenzen den Tag am Monatsende und beachten Schaltjahre", () => {
 const monthly={dueDate:"2026-01-01",dueTime:"12:00",recurrence:{count:1,unit:"months"},subtasks:[{id:"a",title:"A",done:true}]};
 const january=completeTask(monthly,Date.parse("2026-01-31T11:45Z"));
 assert.equal(january.dueDate,"2026-02-28");assert.equal(january.dueTime,"12:45");assert.equal(january.subtasks[0].done,false);
 assert.equal(completeTask(monthly,Date.parse("2028-01-31T11:45Z")).dueDate,"2028-02-29");
 assert.equal(completeTask({...monthly,recurrence:{count:12,unit:"months"}},Date.parse("2028-02-29T11:45Z")).dueDate,"2029-02-28");
 assert.equal(completeTask({...monthly,recurrence:{count:2,unit:"months"}},Date.parse("2026-12-31T11:45Z")).dueDate,"2027-02-28");
 assert.equal(monthly.dueDate,"2026-01-01");
});
test("Monatsabstand kommt ab Erledigung und behält Sommerzeit- und Abschlussregeln", () => {
 const next=completeTask({dueDate:"2025-12-01",dueTime:"12:00",recurrence:{count:2,unit:"months",total:2}},Date.parse("2026-01-29T01:30Z"));
 assert.equal(next.dueDate,"2026-03-29");assert.equal(next.dueTime,"03:00");assert.equal(next.recurrence.completed,1);
 const done=completeTask(next,Date.parse("2026-03-29T02:00Z"));assert.equal(done.done,true);assert.equal(done.dueDate,"2026-03-29");
 const dateOnly=completeTask({recurrence:{count:1,unit:"months"}},Date.parse("2026-04-30T23:30Z"));
 assert.equal(dateOnly.dueDate,"2026-06-01");assert.equal(dateOnly.dueTime,undefined);
});
