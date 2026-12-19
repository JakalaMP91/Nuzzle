import test from "node:test";
import assert from "node:assert/strict";
import { daysForPerson, symptomStats, calendarPeriod, previousPeriod } from "./diary-stats.ts";
import { diaryCsv, exportRecord, selectedRecords } from "./diary-export.ts";
import { automaticSymptomColor, symptomDayBackground, symptomTint } from "./diary-symptom-colors.ts";

const period = {start:"2026-03-27",end:"2026-03-31"};
const today = "2026-03-30";
const row = (id,kind,at,data={},person="PersonB",title=kind) => ({id,kind,title,at,data,person,revision:1});

test("unterschiedliche Symptomfarben erzeugen gleich große Segmente mit stärkeabhängiger Intensität", () => {
  const a = { ...row("a","symptom","2026-03-28T10:00",{severity:2}),symptomColor:"#34754e" };
  const b = { ...row("b","symptom","2026-03-28T11:00",{severity:9}),symptomColor:"#3c65ae" };
  const c = { ...a, id:"c",data:{severity:4} };
  assert.match(symptomTint(a),/#34754e 27%/);
  const gradient = symptomDayBackground([a,b,c]);
  assert.match(gradient,/^conic-gradient/);
  assert.match(gradient,/#34754e 37%.*0% 50%/);
  assert.match(gradient,/#3c65ae 62%.*50% 100%/);
});

test("Symptome erhalten eine stabile persönliche Farbe bis zur manuellen Auswahl", () => {
  const color = automaticSymptomColor("PersonB", "Kopfschmerz morgens");
  assert.match(color, /^#[a-f0-9]{6}$/);
  assert.equal(automaticSymptomColor("PersonB", " KOPFSCHMERZ   MORGENS "), color);
  assert.notEqual(automaticSymptomColor("PersonA", "Kopfschmerz morgens"), color);
  const first = row("first", "symptom", "2026-03-28T10:00", {severity:4}, "PersonB", "Kopfschmerz morgens");
  const second = {...first, id:"second", title:"Übelkeit"};
  assert.ok(symptomTint(first).includes(color));
  assert.match(symptomDayBackground([first,second]), /^conic-gradient/);
  assert.ok(symptomTint({...first, symptomColor:"#102030"}).includes("#102030"));
});

test("Symptom über Mitternacht zählt einmal, Kalendertage und Erfassungsabdeckung getrennt", () => {
  const rows = [
    row("event","symptom","2026-03-28T23:40",{end:"2026-03-29T04:10", severity:6},"PersonB","Übelkeit"),
    row("other","symptom","2026-03-29T05:30",{ongoing:true,severity:10},"PersonB","Aufstoßen"),
    row("check","checkin","2026-03-29T18:00",{status:"symptoms"}),
    row("clear","checkin","2026-03-27T18:00",{status:"free"}),
    row("missing","checkin","2026-03-30T18:00",{status:"incomplete"}),
    row("hidden","symptom","2026-03-29T12:00",{severity:10},"PersonA","Übelkeit"),
  ];
  const days = daysForPerson(rows,"PersonB",period,today,"Übelkeit");
  assert.deepEqual(symptomStats(days), {
    events:1,affected:2,documented:4,missing:1,
    strengths:[6],mean:6,max:6,duration:210,timed:1,running:0,untimed:0,
  });
  const carry = symptomStats(daysForPerson(rows,"PersonB",{start:"2026-03-29",end:"2026-03-29"},today,"Übelkeit"));
  assert.equal(carry.events,0);
  assert.equal(carry.affected,1);
  assert.equal(carry.mean,null);
});
test("Laufend endet für Auswertungen heute, Mitternachtsende und fehlende Dauer zählen korrekt",()=>{
  const rows = [row("done","symptom","2026-03-27T23:00",{end:"2026-03-28T00:00",severity:3}),
    row("active","symptom","2026-03-29T22:00",{ongoing:true,severity:5}),
    row("unknown","symptom","2026-03-29T06:00",{severity:0})];
  const days = daysForPerson(rows,"PersonB",period,today);
  assert.deepEqual(days.map(d => d.symptoms.length), [1,0,2,1,0]);
  const stats = symptomStats(days);
  assert.equal(stats.documented,3); assert.equal(stats.running,1); assert.equal(stats.untimed,1);
  assert.equal(stats.duration,60); assert.equal(stats.mean,8/3);
});
test("Datum ohne Uhrzeit erfordert keinen Tagesabschluss und führt zu keiner geschätzten Startzeit", () => {
  const rows = [
    row("duration","symptom","2026-03-28T00:00",{dateOnly:true,durationHours:2.5,severity:4}),
    row("end","symptom","2026-03-29T00:00",{dateOnly:true,end:"2026-03-29T15:00",severity:3}),
    row("food","meal","2026-03-30T12:00",{}),
  ];
  const stats = symptomStats(daysForPerson(rows,"PersonB",period,today));
  assert.equal(stats.documented,3);
  assert.equal(stats.duration,150);
  assert.equal(stats.timed,1);
  assert.equal(stats.untimed,1);
  const record = exportRecord(rows[0],{notes:false,nutrition:false}).fields;
  assert.equal(record["Uhrzeit (Berlin)"],"");
  assert.equal(record["Dauer (h)"],"2.5");
});
test("Kalenderwochen beginnen montags und der Vorzeitraum hat auch über Monatsgrenzen dieselbe Länge",()=>{
  assert.deepEqual(calendarPeriod("2026-01-01","week"),{start:"2025-12-29",end:"2026-01-04"});
  assert.deepEqual(calendarPeriod("2026-01-31","month",1),{start:"2026-02-01",end:"2026-02-28"});
  assert.deepEqual(previousPeriod(period),{start:"2026-03-22",end:"2026-03-26"});
});
test("Export prüft Profil und Kategorien, Notizen und Schätzungen bleiben abwählbar, Freitext wird CSV-sicher",()=>{
  const rows = [
    row("food","meal","2026-03-28T12:00",{note:"privat",nutrition:{energyKcal:{min:300,max:400}},ingredients:[{name:"Reis",status:"unclear"}]},"PersonB","=FORMEL()"),
    row("private","medication","2026-03-28T12:00",{note:"vertraulich"},"PersonA","Fremdes Medikament"),
    row("out","meal","2026-03-20T12:00"),
    row("profile","profile","2026-03-28T12:00",{secret:"PERSONAL"}),
  ];
  const options = {people:["PersonB","PersonA"],kinds:["meal","medication"],coverage:{PersonB:["meal"],PersonA:["meal"]},today,period,notes:false,nutrition:false};
  const selected = selectedRecords(rows,options);
  assert.deepEqual(selected.map(e => e.id),["food"]);
  const csv = diaryCsv(selected.map(e=>exportRecord(e,options)));
  assert.match(csv,/Unklar/); assert.match(csv,/"'=FORMEL\(\)"/);
  assert.doesNotMatch(csv,/privat|kcal|300|Fremdes Medikament|PERSONAL/);
  const all = diaryCsv(selected.map(e=>exportRecord(e,{...options,notes:true,nutrition:true})));
  assert.match(all,/privat/); assert.match(all,/geschätzt \(kcal\)/); assert.match(all,/350/);
});
test("Analyseexport verlangt ausdrückliche Auswahl und vollständige Freigabe ihrer Quellen",()=>{
  const e = row("ai","analysis","2026-04-04T10:00",{selection:{from:period.start,to:period.end,notes:true,categories:["meal","symptom"]},findings:[]});
  const options = {people:["PersonB"],kinds:["meal","analysis","symptom"],coverage:{PersonB:["meal","analysis","symptom"]},today,period,notes:false,nutrition:false};
  assert.deepEqual(selectedRecords([e],options),[]);
  assert.deepEqual(selectedRecords([e],{...options,analysisIds:["ai"]}),[]);
  assert.deepEqual(selectedRecords([e],{...options,analysisIds:["ai"],notes:true,kinds:["analysis","meal"]}),[]);
  assert.deepEqual(selectedRecords([e],{...options,analysisIds:["ai"],notes:true}),[e]);
});
