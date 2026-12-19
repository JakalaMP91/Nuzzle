export type SymptomReminders = {
  afterEnabled: boolean;
  afterHours: number;
  eveningEnabled: boolean;
  eveningTime: string;
};

const defaults: SymptomReminders = {
  afterEnabled: true,
  afterHours: 6,
  eveningEnabled: true,
  eveningTime: "21:00",
};

export function validSymptomReminders(value: unknown): value is SymptomReminders {
  if (!value || typeof value !== "object") return false;
  const { afterEnabled, afterHours, eveningEnabled, eveningTime } = value as Partial<SymptomReminders>;
  return typeof afterEnabled === "boolean" && typeof eveningEnabled === "boolean" &&
    typeof afterHours === "number" && Number.isInteger(afterHours) && afterHours >= 1 && afterHours <= 24 &&
    typeof eveningTime === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(eveningTime);
}

export function symptomReminders(value: unknown): SymptomReminders {
  return validSymptomReminders(value) ? value : defaults;
}
