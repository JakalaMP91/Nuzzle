import type { Entry, Kind, Person } from "./diary-model";
import { bristolLabel } from "./diary-bristol.ts";
import { checkinLabels, germanDay, inPeriod, kindLabels, type Period } from "./diary-stats.ts";
import { mealPortionFactor, mealPortionLabel, portionIngredientQuantity, portionNutrition } from "./diary-portion.ts";
import { headacheQuestions, isHeadacheDetails, isSymptomImpact, medicationEffects, symptomImpactQuestions } from "./diary-symptom-details.ts";

type ExportOptions = {
  people: Person[]; kinds: Kind[]; period: Period; notes: boolean; nutrition: boolean;
  today: string; coverage?: Partial<Record<Person, Kind[]>>; analysisIds?: string[];
};
export const nutrientLabels = {
  energyKcal: ["Energie", "kcal"], proteinG: ["Eiweiß", "g"], fatG: ["Fett", "g"], carbsG: ["Kohlenhydrate", "g"],
} as const;
const ingredientStatus: Record<string, string> = { confirmed: "Bestätigt", suspected: "Vermutet", unclear: "Unklar", rejected: "Abgelehnt" };
const sources: Record<string, string> = { manual: "Manuell", recipe: "Nuzzle-Rezept", photo: "Foto", text: "Beschreibung", link: "Link", voice: "Sprache" };
export const objectValue = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const textValue = (value: unknown) => typeof value === "number" || typeof value === "string" ? String(value) : "";

export function selectedRecords(entries: Entry[], options: ExportOptions) {
  return entries.filter(entry => options.people.includes(entry.person) && options.kinds.includes(entry.kind) &&
    (!options.coverage || options.coverage[entry.person]?.includes(entry.kind)) &&
    (entry.kind === "analysis" ? options.analysisIds?.includes(entry.id) && exportableAnalysis(entry, options) : inPeriod(entry, options.period, options.today)))
    .sort((a, b) => a.person.localeCompare(b.person) || a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}
export function exportableAnalysis(entry: Entry, options: ExportOptions) {
  const selection = objectValue(entry.data.selection);
  return entry.kind === "analysis" && options.people.includes(entry.person) &&
    (!options.coverage || options.coverage[entry.person]?.includes("analysis")) &&
    typeof selection.from === "string" && selection.from >= options.period.start &&
    typeof selection.to === "string" && selection.to <= options.period.end &&
    selection.from <= selection.to && (selection.notes === false || options.notes) &&
    Array.isArray(selection.categories) && selection.categories.length > 0 &&
    selection.categories.every(k => options.kinds.includes(k) && (!options.coverage || options.coverage[entry.person]?.includes(k)));
}
export type ExportRecord = { person: Person; kind: Kind; fields: Record<string, string> };
export function exportRecord(entry: Entry, options: Pick<ExportOptions, "notes" | "nutrition">): ExportRecord {
  const d = entry.data;
  const fields: Record<string, string> = {
    Person: entry.person, Datum: germanDay(entry.at.slice(0, 10)), "Uhrzeit (Berlin)": entry.kind === "symptom" && d.dateOnly === true ? "" : entry.at.slice(11, 16),
    Kategorie: kindLabels[entry.kind], Bezeichnung: entry.title, "Eintrags-ID": entry.id,
  };
  const add = (name: string, value: unknown) => { if (textValue(value) !== "") fields[name] = textValue(value); };
  const addAnswer = (name: string, value?: boolean) => { if (value !== undefined) add(name, value ? "Ja" : "Nein"); };
  switch (entry.kind) {
    case "meal": {
      const factor = mealPortionFactor(d);
      add("Herkunft", sources[String(d.source)] ?? d.source);
      add("Quelllink", d.sourceUrl);
      add("Rezept-ID", d.recipeId);
      add("Mahlzeiten-Gruppe", d.groupId);
      add("Portion", mealPortionLabel(d));
      add("Abweichung", d.deviation);
      if (Array.isArray(d.ingredients)) d.ingredients.forEach((value, i) => {
        const ingredient = objectValue(value);
        const column = "Zutat " + (i + 1);
        add(column, ingredient.name);
        add(column + " Status", ingredientStatus[String(ingredient.status)] ?? ingredient.status);
        const quantity = portionIngredientQuantity({
          amount: textValue(ingredient.amount) || (typeof ingredient.minG === "number" && typeof ingredient.maxG === "number"
            ? String(ingredient.minG) + "-" + String(ingredient.maxG) + " g" : undefined),
          unit: textValue(ingredient.unit), detail: textValue(ingredient.detail), estimated: ingredient.estimated === true,
        }, factor);
        add(column + " Menge", quantity.amount);
        add(column + " Einheit", quantity.unit);
        add(column + " Beschreibung", quantity.detail);
        if (quantity.estimated) add(column + " Menge geschätzt", "Ja");
      });
      if (options.nutrition && d.nutrition) {
        const nutrition = objectValue(d.nutrition);
        for (const [key, [label, unit]] of Object.entries(nutrientLabels)) {
          add(label + " geschätzt (" + unit + ")", portionNutrition(nutrition[key], factor, key === "energyKcal"));
        }
        if (nutrition.stale === true) fields["Nährwertschätzung"] = "Veraltet";
      }
      break;
    }
    case "symptom":
      add("Stärke (0 bis 10)", d.severity);
      add("Ende (Berlin)", d.end);
      add("Dauer (h)", d.durationHours);
      fields["Verlauf"] = d.ongoing === true ? "Dauert an" : d.end || d.durationHours ? "Beendet" : "Dauer unbekannt";
      add("Verknüpfte Mahlzeit (ID)", d.mealId);
      add("Bristol-Typ", d.bristol);
      add("Stuhlgang (Berlin)", d.stoolAt);
      if (isSymptomImpact(d.impact)) {
        const impact = d.impact;
        for (const [key, label] of symptomImpactQuestions) addAnswer(label, impact[key]);
      }
      if (isHeadacheDetails(d.headache)) {
        const headache = d.headache;
        for (const group of headacheQuestions) {
          for (const [key, label] of group.questions) addAnswer(label, headache.answers?.[key]);
        }
        addAnswer("Medikamente eingenommen?", headache.medicationTaken);
        headache.medications?.forEach((item, index) => {
          const prefix = "Akutmedikament " + (index + 1);
          add(prefix, item.name);
          add(prefix + " Menge pro Einnahme", item.dose);
          add(prefix + " Einheit", item.unit);
          add(prefix + " Einnahmen pro Tag", item.timesPerDay);
          if (item.effect) add(prefix + " Wirkung", medicationEffects[item.effect]);
        });
      }
      break;
    case "stool":
      add("Bristol-Typ", d.bristol);
      add("Konsistenz", bristolLabel(d.bristol));
      break;
    case "checkin": add("Tagesabschluss", checkinLabels[d.status as keyof typeof checkinLabels]); break;
    case "stress": add("Stress (0 bis 10)", d.level); break;
    case "sleep": add("Schlafdauer (h)", d.hours); add("Schlafqualität (1 bis 5)", d.quality); break;
    case "medication": add("Dosis", d.dose); add("Einheit", d.unit); add("Anlass", d.reason); break;
    case "sport": add("Dauer (Min.)", d.durationMinutes); add("Intensität (0 bis 10)", d.intensity); break;
    case "treatment":
      add("Dauer (Min.)", d.durationMinutes);
      add("Besserung (0 bis 10)", d.effect);
      add("Gebessertes Symptom", d.improvedSymptom);
      break;
    case "analysis": {
      const selection = objectValue(d.selection);
      add("Analysezeitraum von", selection.from);
      add("Analysezeitraum bis", selection.to);
      add("Symptomauswahl",selection.symptom);
      if (Array.isArray(d.findings) && !d.findings.length) add("Ergebnis","Noch keine belastbaren Muster erkennbar");
      if (Array.isArray(d.findings)) d.findings.forEach((value,i) => {
        const finding = objectValue(value);
        const prefix = "Beobachtung " + (i + 1);
        add(prefix, finding.observation);
        if (Array.isArray(finding.evidence)) add(prefix + " · Beleg-IDs",finding.evidence.filter(id => typeof id === "string").join(", "));
        add(prefix + " · Zeitlicher Abstand",finding.interval);
        add(prefix + " · Unsicherheit",finding.uncertainty);
        add(prefix + " · Alternative Erklärungen",finding.alternatives);
      });
      break;
    }
  }
  if (options.notes) add("Persönliche Notiz", d.note);
  return { person: entry.person, kind: entry.kind, fields };
}
export function diaryCsv(records: ExportRecord[]) {
  const columns = [...new Set(records.flatMap(record => Object.keys(record.fields)))];
  const escape = (raw: string) => {
    // Text cells must stay text when opened in spreadsheet applications.
    const value = /^[\s]*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + [columns, ...records.map(record => columns.map(column => record.fields[column] ?? ""))]
    .map(row => row.map(escape).join(";")).join("\r\n");
}
