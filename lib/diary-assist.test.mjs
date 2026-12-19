import test from "node:test";
import assert from "node:assert/strict";
import { analysisPayload, berlinNow, daysBefore, resolveEvidence, selectionEntries, selectionVersion } from "./diary-assist.ts";

const base = {id:"own",person:"PersonB",at:"2026-03-27T18:30",kind:"meal",title:"Reis",revision:1,data:{}};
const selection = {from:"2026-03-27",to:"2026-03-29",categories:["symptom","meal"],symptom:"",notes:false};
test("Analyseauswahl trennt Eigentümer, Zeitraum, Symptomauswahl und abgeleitete Berichte",()=>{
  const entries = [base,{...base,id:"other",person:"PersonA"},{...base,id:"report",kind:"analysis"},
    {...base,id:"old",at:"2026-03-26T19:00"},{...base,id:"next",at:"2026-03-30T00:00"},
    {...base,id:"carried",kind:"symptom",title:"Übelkeit",at:"2026-03-26T22:00",data:{end:"2026-03-27T09:00"}},
    {...base,id:"open",kind:"symptom",title:"Druck",at:"2026-03-26T22:50",data:{ongoing:true}}];
  assert.deepEqual(selectionEntries(entries,"PersonB",{...selection,symptom:"Übelkeit"},"2026-03-29").map(e=>e.id),["carried","own"]);
  assert.deepEqual(selectionEntries(entries,"PersonB",selection,"2026-03-29").map(e=>e.id),["carried","open","own"]);
});
test("Analyse sendet freigegebene Felder und ausschließlich bestätigte Zutaten",()=>{
  const meal = {...base,data:{portion:"klein",note:"private",recipeId:"hidden",unexpected:"hidden",ingredients:[
    {name:"Reis",amount:"250 g",status:"confirmed"},{name:"Zwiebel",status:"unclear"},{name:"Öl",status:"rejected"}]}};
  const [clean] = analysisPayload([meal],false);
  assert.deepEqual(clean,{ref:"1",kind:"meal",title:"Reis",at:base.at,fields:{portion:"klein",ingredients:[{name:"Reis",amount:"250 g"}]}});
  const withDeviation = {...meal,data:{...meal.data,deviation:"ohne Reis"}};
  assert.deepEqual(analysisPayload([withDeviation],false)[0].fields,{portion:"klein",ingredients:[],personalVariation:true});
  assert.equal(analysisPayload([withDeviation],true)[0].fields.deviation,"ohne Reis");
  assert.equal(analysisPayload([meal],true)[0].fields.note,"private");
  assert.deepEqual(analysisPayload([{...base,kind:"stress",data:{level:0,value:20,note:"x"}}],false)[0].fields,{level:0});
});
test("Nur tatsächlich ausgewählte Belege werden angezeigt, einmal je Eintrag",()=>{
  const finding = {observation:"Beobachtung",evidence:["1","1"],interval:"unsicher",uncertainty:"lückenhaft",alternatives:"unklar"};
  assert.deepEqual(resolveEvidence([finding],[base])[0].evidence,["own"]);
  for(const refs of [["2"],["0"],[""],["1","unbekannt"],[]]) assert.deepEqual(resolveEvidence([{...finding,evidence:refs}],[base]),[]);
  assert.notDeepEqual(selectionVersion([base]),selectionVersion([{...base,revision:2}]));
});
test("Vorauswahl enthält 28 Berliner Kalendertage auch über Sommerzeitgrenzen",()=>{
  assert.equal(daysBefore("2026-04-04",27),"2026-03-08");
  assert.equal(berlinNow(new Date("2026-03-29T22:30:00Z")),"2026-03-30T00:30");
});
