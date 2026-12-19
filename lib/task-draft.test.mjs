import assert from "node:assert/strict";
import test from "node:test";
import { taskDraftChanged } from "./task-draft.ts";
const legacy={title:"Test",status:"open",assignee:"Ich",note:"Hinweis"};
const viewed={title:"Test",status:"open",assignee:"PersonB",description:"Hinweis",images:[],comments:[]};
test("Alte Aufgaben unverändert ansehen verursacht keine neue Version",()=>{assert.equal(taskDraftChanged(legacy,viewed),false)});
test("Neue Kommentare und geänderte Felder werden erkannt",()=>{
 assert.equal(taskDraftChanged(legacy,{...viewed,description:"Neu"}),true);
 assert.equal(taskDraftChanged(legacy,{...viewed,comments:[{id:"1"}]}),true);
 assert.equal(taskDraftChanged(legacy,{...viewed,images:["bild"]}),true);
});

test("Unteraufgaben und Wiederholung werden als Änderung erkannt",()=>{
 assert.equal(taskDraftChanged(legacy,{...viewed,subtasks:[{id:"x",title:"A",done:false}]}),true);
 assert.equal(taskDraftChanged(legacy,{...viewed,recurrence:{count:2,unit:"weeks"}}),true);
});


test("Tägliche Erinnerung wird als Änderung des Entwurfs erkannt", () => {
 const before={title:"Offen",status:"open",assignee:"PersonB"};
 assert.equal(taskDraftChanged(before,{...before,remindUndated:true}),true);
 assert.equal(taskDraftChanged(before,{...before,remindUndated:false}),false);
});


test("Datum entfernen und Unteraufgabe umbenennen werden gespeichert", () => {
 const task={title:"A",status:"open",assignee:"PersonB",dueDate:"2026-11-21",dueTime:"12:00",subtasks:[{id:"a",title:"Vorher",done:true}]};
 assert.equal(taskDraftChanged(task,{...task,dueDate:undefined,dueTime:undefined}),true);
 assert.equal(taskDraftChanged(task,{...task,subtasks:[{id:"a",title:"Nachher",done:true}]}),true);
});
