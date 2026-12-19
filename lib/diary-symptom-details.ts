import { maxMedicationPresets } from "./diary-medication.ts";

export const symptomImpactQuestions = [
  ["work", "Bei der Arbeit ausgefallen?"],
  ["leisure", "In der Freizeit ausgefallen?"],
] as const;

export const headacheQuestions = [
  { title: "Lokalisation", questions: [["bilateral", "Beidseitig"], ["unilateral", "Einseitig"]] },
  { title: "Schmerzart", questions: [["pulsating", "Pochend oder pulsierend"], ["pressing", "Dumpf oder drückend"]] },
  { title: "Begleitsymptome", questions: [
    ["worseWithActivity", "Stärker bei körperlicher Aktivität"], ["nausea", "Übelkeit"], ["vomiting", "Erbrechen"],
    ["lightSensitivity", "Lichtempfindlichkeit"], ["noiseSensitivity", "Lärmempfindlichkeit"],
    ["smellSensitivity", "Geruchsempfindlichkeit"], ["dizziness", "Schwindel"],
    ["concentration", "Konzentrationsstörungen"], ["fatigue", "Müdigkeit oder Erschöpfung"], ["aura", "Migräneaura"],
  ] },
] as const;

export const medicationEffects = { poor: "Schlecht", medium: "Mittel", good: "Gut" } as const;
export type MedicationEffect = keyof typeof medicationEffects;
type ImpactKey = typeof symptomImpactQuestions[number][0];
type HeadacheKey = typeof headacheQuestions[number]["questions"][number][0];
type Answers<Key extends string> = Partial<Record<Key, boolean>>;
export type SymptomImpact = Answers<ImpactKey>;
export type HeadacheMedication = {
  presetId: string; name: string; dose?: string; unit?: string; timesPerDay?: number; effect?: MedicationEffect;
};
export type HeadacheDetails = {
  answers?: Answers<HeadacheKey>; medicationTaken?: boolean; medications?: HeadacheMedication[];
};

const impactKeys = new Set<string>(symptomImpactQuestions.map(([key]) => key));
const headacheKeys = new Set<string>(headacheQuestions.flatMap(group => group.questions.map(([key]) => key)));

export function isHeadacheTitle(title: string): boolean {
  return /kopf[\s-]*(?:schmerz|weh)|\bmigrane|\bmigraine/i.test(
    title.normalize("NFKD").replace(/[\u0300-\u036f]/g, ""),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validAnswers(value: unknown, keys: Set<string>) {
  return isRecord(value) && Object.entries(value).every(([key, answer]) => keys.has(key) && typeof answer === "boolean");
}

function isHeadacheMedication(value: unknown): value is HeadacheMedication {
  return isRecord(value) &&
    typeof value.presetId === "string" && /^[a-zA-Z0-9-]{1,48}$/.test(value.presetId) &&
    typeof value.name === "string" && !!value.name.trim() && value.name.length <= 160 &&
    (value.dose === undefined || typeof value.dose === "string" && value.dose.length <= 60) &&
    (value.unit === undefined || typeof value.unit === "string" && value.unit.length <= 40) &&
    (value.timesPerDay === undefined || Number.isSafeInteger(value.timesPerDay) && Number(value.timesPerDay) > 0) &&
    (value.effect === undefined || typeof value.effect === "string" && Object.hasOwn(medicationEffects, value.effect));
}

export function isSymptomImpact(value: unknown): value is SymptomImpact {
  return validAnswers(value, impactKeys);
}

export function isHeadacheDetails(value: unknown): value is HeadacheDetails {
  if (!isRecord(value) || !Object.keys(value).every(key => ["answers", "medicationTaken", "medications"].includes(key))) return false;
  const { answers, medicationTaken, medications } = value;
  return (answers === undefined || validAnswers(answers, headacheKeys)) &&
    (medicationTaken === undefined || typeof medicationTaken === "boolean") &&
    (medications === undefined || medicationTaken === true && Array.isArray(medications) && medications.length <= maxMedicationPresets &&
      medications.every(isHeadacheMedication) && new Set(medications.map(medication => medication.presetId)).size === medications.length);
}
