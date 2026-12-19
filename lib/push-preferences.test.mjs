import assert from "node:assert/strict";
import test from "node:test";
import { shoppingNotifications, reminderForDevice } from "./push-scheduler.ts";
import { taskNotificationAt, taskReminderState } from "./task-reminders.ts";
test("Tagesaufgabe: 8 Uhr oder Gerätezeit, ohne frühere Fälligkeit", () => {
 const task={id:1,title:"A",assignee:"Gemeinsam",dueDate:"2026-06-01"}; const due=taskNotificationAt(task);
 assert.equal(new Date(due).toISOString(),"2026-06-01T06:00:00.000Z");
 assert.equal(new Date(taskNotificationAt(task,"09:30")).toISOString(),"2026-06-01T07:30:00.000Z");
 assert.equal(reminderForDevice(task,"PersonB",due-86400000,due-1),null); assert.equal(reminderForDevice(task,"PersonB",due-86400000,due).state,"overdue"); assert.equal(taskReminderState(task,due),"upcoming");
});
test("Einkauf: Karenzzeit, Fehlklick, eigene und rückgängig gemachte Änderungen", () => {
 const now=2000000000000, old=now-1800000, recent=now-60000; const item={id:old,name:"Milch",addedAt:old,createdBy:"PersonA"};
 const data={items:[item,{id:recent,name:"Kaffee",addedAt:recent,createdBy:"PersonA"},{...item,id:old+1,createdBy:"PersonB"}],purchaseHistory:[{id:"ok",item,checkedAt:now-360000,actor:"PersonA"},{id:"misclick",item:{...item,addedAt:now-400000},checkedAt:now-360000,actor:"PersonA"},{id:"undo-window",item,checkedAt:recent,actor:"PersonA"}]};
 const events=shoppingNotifications(data,"PersonB",now-3600000,now);
 assert.deepEqual(events.added,[]);
 assert.deepEqual(events.purchased.map(x=>x.key),["shopping-bought:ok"]);
 assert.deepEqual(shoppingNotifications(data,"PersonB",now-3600000,recent+300000).added.map(x=>x.key),
   [`shopping-add:${old}`,`shopping-add:${recent}`]);
 const empty={ added:[], purchased:[] };
 assert.deepEqual(shoppingNotifications({items:[],purchaseHistory:[]},"PersonB",now-3600000,now),empty);
 assert.deepEqual(shoppingNotifications(data,"PersonB",now-120000,now),empty);
});
