import type { DiaryState, Entry, Kind, Person } from "./diary-model";
import { diaryIngredientQuantity } from "./diary-ingredient.ts";
import { mealPortionLabel } from "./diary-portion.ts";
import { bristolLabel } from "./diary-bristol.ts";
import { isSymptomImpact } from "./diary-symptom-details.ts";
export type { Ingredient } from "./diary-ingredient.ts";

export const diaryLabels: Record<Kind, string> = {
  meal: "Mahlzeit", symptom: "Symptom", stress: "Stress", sleep: "Schlaf",
  medication: "Medikament", stool: "Stuhlgang", checkin: "Tagesabschluss", profile: "Persönliche Auswahl",
  sport: "Sport", treatment: "Medizinische Behandlung",
  reminder: "Erinnerung", analysis: "Musteranalyse",
};
export const sharingLabels = {meal:"Mahlzeiten", symptom:"Symptome", stress:"Stress", sleep:"Schlaf", medication:"Medikamente", stool:"Stuhlgang",
  sport:"Sport", treatment:"Medizinische Behandlungen", checkin:"Tagesabschlüsse"} as const;
export type DiaryRecipe = {id:string;title:string; ingredients:{name:string;detail:string;optional?:boolean}[];servings?:number|null};
export type Snapshot = DiaryState;
export const symptoms = {
  Magen:["Völlegefühl","Frühe Sättigung","Übelkeit","Oberbauchschmerz","Oberbauchbrennen","Aufstoßen"],
  Darm:["Bauchschmerz","Bauchkrampf","Blähungen","Durchfall","Verstopfung","Drang"],
};
export function berlinNow(time = Date.now()) {
  const values = Object.fromEntries(new Intl.DateTimeFormat("de-DE",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(time).map(part=>[part.type,part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}
export function formatDay(day:string) {
  return new Intl.DateTimeFormat("de-DE",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(day+"T12:00Z"));
}
export function newEntry(kind:Kind,person:Person,day?:string):Entry {
  const now = berlinNow();
  return {id:crypto.randomUUID(),revision:0,at:day ? day + now.slice(10) : now,person,kind,title:"",data:{}};
}
export function fromRecipe(recipe:DiaryRecipe) {
  return {title:recipe.title,data:{recipeId:recipe.id,source:"Nuzzle-Rezept",ingredients:recipe.ingredients.map(i=>({
    name:i.name,status:i.optional?"unclear":"suspected",
    ...diaryIngredientQuantity(i.detail ? {amount:i.detail,detail:recipe.servings?"(Rezept für "+recipe.servings+" Portionen)":"(Rezeptmenge)"} : {}),
  }))}};
}
export function diaryEntryTime(entry: Entry) {
  return entry.kind === "symptom" && entry.data.dateOnly === true ? "" : entry.at.slice(11, 16);
}
export function stringList(value:unknown):string[] {
  return Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"):[];
}
export const checkinLabels:Record<string,string> = {free:"Beschwerdefrei",symptoms:"Beschwerden erfasst",incomplete:"Nicht vollständig erfasst"};
export function entryText(entry:Entry) {
  const d=entry.data;
  switch(entry.kind) {
    case "symptom": {
      const impact = isSymptomImpact(d.impact) ? d.impact : {};
      return ["Stärke "+d.severity+"/10",typeof d.durationHours === "number" ? d.durationHours.toLocaleString("de-DE")+" h" : "",
        d.ongoing?"Dauert an":d.end?"Beendet":"", impact.work && "Ausfall bei der Arbeit", impact.leisure && "Ausfall in der Freizeit", d.note]
        .filter(Boolean).join(" · ");
    }
    case "stool": return ["Bristol-Typ " + d.bristol, bristolLabel(d.bristol), d.note].filter(Boolean).join(" · ");
    case "meal": return [mealPortionLabel(d),d.deviation,d.source].filter(Boolean).join(" · ");
    case "stress": return "Anspannung "+d.level+"/10";
    case "sleep": return [d.hours!=null?d.hours+" Stunden":"",d.quality!=null?"Qualität "+d.quality+"/5":""].filter(Boolean).join(" · ");
    case "medication": return [d.dose,d.unit,d.reason].filter(Boolean).join(" ");
    case "sport": return d.durationMinutes + " Min. · Intensität " + d.intensity + "/10";
    case "treatment": return [d.durationMinutes + " Min.", typeof d.effect === "number" && "Besserung " + d.effect + "/10", d.improvedSymptom]
      .filter(Boolean).join(" · ");
    case "checkin": return checkinLabels[String(d.status)];
    default:return "";
  }
}
