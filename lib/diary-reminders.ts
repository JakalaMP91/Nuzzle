import { diaryPersonForEmail } from "./diary-service.ts";
import type { Person } from "./diary-model.ts";
import { mealStarts, medicationPresets, presetForOccasion, type MealOccasion } from "./diary-medication.ts";
import { symptomReminders, type SymptomReminders } from "./diary-symptom-reminders.ts";
import { taskDueAt, taskNotificationAt } from "./task-reminders.ts";
import { pushAttemptId } from "./push-correlation.ts";
import { parsePushSubscription, type StoredPushSubscription } from "./push-subscription.ts";
import type { PushConfig, NestPushMessage } from "./push-send.ts";

type Settings = { mode: "daily" | "medication" | "afterMeal"; time?: string; delayMinutes?: number; quietStart?: string; quietEnd?: string; paused?: boolean; snoozeUntil?: string };
type Reminder = { id: string; person: Person; at: string; revision: number; data: Settings };
type Meal = { id: string; person: Person; at: string; revision: number };
type Occasion = {
  key: string; due: number; meal?: Meal; medicationNames?: string[]; profile?: Pick<Reminder, "id" | "revision">;
};
type Rule = Omit<Reminder, "data"> & { title: string; data: string; kind: "profile" | "reminder" | "symptom" };
type ScheduledNotice = { rule: Rule; occasion: Occasion; key: string };
type Device = { endpoint: string; author: Person; subscription: string; created_at: number };
type Dependencies = { db?: Pick<D1Database, "prepare">; config: PushConfig & { NEST_COMMENT_AUTHORS?: string };
  send: (subscription: StoredPushSubscription, message: NestPushMessage) => Promise<number>; now?: number };
const minute = 60_000;
const berlin = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year:"numeric", month:"2-digit",
  day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23" });
const local = (timestamp: number) => berlin.format(timestamp).replace(" ", "T");
const shiftDay = (day: string, delta: number) => new Date(Date.parse(day + "T12:00Z") + delta * 86400_000).toISOString().slice(0, 10);
const clock = (at: string) => taskDueAt({ dueDate: at.slice(0, 10), dueTime: at.slice(11) });
// Existing household timing advances a missing spring minute to the first real minute.
const wallTime = (day: string, time: string) => taskNotificationAt({remindUndated:true}, time, Date.parse(day + "T12:00Z"));

function outsideQuietHours(due: number, {quietStart, quietEnd}: Settings): number | null {
  if (!quietStart || !quietEnd || quietStart === quietEnd) return due;
  const at = local(due), time = at.slice(11), day = at.slice(0, 10);
  if (quietStart < quietEnd) return quietStart <= time && time < quietEnd ? wallTime(day, quietEnd) : due;
  if (time >= quietStart) return wallTime(shiftDay(day, 1), quietEnd);
  if (time < quietEnd) return wallTime(day, quietEnd);
  return due;
}

export function diaryOccasions(reminder: Reminder, meals: Meal[], now: number): Occasion[] {
  const settings = reminder.data;
  if (settings.paused || outsideQuietHours(now, settings) !== now) return [];
  const today = local(now).slice(0, 10), created = clock(reminder.at);
  if (created === null || created > now) return [];
  const snooze = settings.snoozeUntil ? clock(settings.snoozeUntil) : null;
  if (snooze !== null && now < snooze) return [];
  const events: Occasion[] = [];
  function add(key: string, due: number | null, meal?: Meal, explicit = false) {
    if (due === null || created === null || due < created || (!explicit && snooze !== null && due <= snooze)) return;
    const adjusted = outsideQuietHours(due, settings);
    if (adjusted !== null && adjusted <= now && now - adjusted < 60 * minute)
      events.push({ key: JSON.stringify([reminder.id, key]), due: adjusted, meal });
  }
  if (snooze !== null) add("snooze:" + snooze, snooze, undefined, true);
  if (settings.mode === "afterMeal") {
    const delay = settings.delayMinutes;
    if (typeof delay === "number" && delay > 0) {
      for (const meal of meals) {
        if (meal.person !== reminder.person || meal.at < reminder.at) continue;
        const time = clock(meal.at);
        if (time !== null) add("meal:" + meal.id, time + delay * minute, meal);
      }
    }
  } else if (settings.time) {
    for (const day of [shiftDay(today, -1), today]) add("day:" + day, wallTime(day, settings.time));
  }
  return events.sort((left, right) => left.due - right.due);
}

function presetOccasions(profile: Pick<Reminder, "id" | "at">, data: { medicationPresets?: unknown }, now: number): Occasion[] {
  const presets = medicationPresets(data.medicationPresets);
  const today = local(now).slice(0, 10);
  return (Object.entries(mealStarts) as [MealOccasion, string][]).flatMap(([occasion, time]) => {
    const due = wallTime(today, time);
    if (due === null || due > now || now - due >= 60 * minute) return [];
    const at = today + "T" + time;
    const medicationNames = presets.filter(preset => preset.when !== "clock" && preset.when !== "manual" &&
      preset.remindFrom && preset.remindFrom <= at && profile.at <= at && presetForOccasion(preset, occasion))
      .map(preset => preset.name);
    if (!medicationNames.length) return [];
    return [{ key: JSON.stringify([profile.id, "medication:" + today + ":" + occasion]), due, medicationNames }];
  });
}

function symptomOccasions(rule: Rule, data: { dateOnly?: boolean; ongoingSince?: number },
  settings: SymptomReminders, profile: Rule | undefined, now: number): Occasion[] {
  const onset = clock(rule.at);
  if (onset === null || onset > now) return [];
  const marked = data.ongoingSince ?? onset;
  const earliest = Math.max(marked, onset);
  const events: Occasion[] = [];
  function add(key: string, due: number | null) {
    if (due !== null && due >= earliest && due <= now && now - due < 60 * minute) {
      events.push({ key: JSON.stringify([rule.id, key]), due, profile });
    }
  }
  if (settings.afterEnabled) {
    const start = data.dateOnly ? marked : onset;
    const interval = settings.afterHours * 60 * minute;
    add("symptom-after:" + marked, Math.max(marked, start + interval));
  }
  if (settings.eveningEnabled) {
    const today = local(now).slice(0, 10);
    for (const day of [shiftDay(today, -1), today]) add("symptom-evening:" + day, wallTime(day, settings.eveningTime));
  }
  return events;
}

function medicationBodies(events: ScheduledNotice[]): string[] {
  const names = new Set(events.flatMap(({ occasion }) => occasion.medicationNames ?? [])
    .map(name => name.trim().replace(/\s+/g, " ")).filter(Boolean));
  const bodies: string[] = [];
  const encoder = new TextEncoder();
  let body = "";
  for (const name of names) {
    const joined = body ? body + "\n" + name : name;
    // The Web Push library allows 3993 plaintext bytes, including JSON metadata.
    if (body && encoder.encode(JSON.stringify(joined)).byteLength > 3200) {
      bodies.push(body);
      body = name;
    } else body = joined;
  }
  if (body) bodies.push(body);
  return bodies.length ? bodies : ["Deine Medikamenteneinnahme steht an."];
}

const claimQuota = `
  INSERT INTO diary_push_event(occasion, person, day, counts_toward_limit)
  SELECT ?1, ?2, ?3, ?4 WHERE
    ?4 = 0 OR EXISTS (SELECT 1 FROM diary_push_event WHERE occasion = ?1 AND day = ?3)
    OR (SELECT COUNT(*) FROM diary_push_event WHERE person = ?2 AND day = ?3 AND counts_toward_limit = 1) < 3
  ON CONFLICT(occasion) DO UPDATE SET occasion=excluded.occasion WHERE diary_push_event.day=excluded.day
  RETURNING occasion`;

const claimDelivery = `
  INSERT INTO push_delivery(endpoint,notification_key,attempted_at,sent)
  SELECT ?1, json_extract(value,'$.key'), ?2, 0 FROM json_each(?3) WHERE
    EXISTS (SELECT 1 FROM push_subscription WHERE endpoint=?1 AND author=?4) AND
    EXISTS (SELECT 1 FROM diary_entry WHERE id=json_extract(value,'$.ruleId') AND revision=json_extract(value,'$.revision') AND deleted=0) AND
    (json_extract(value,'$.guardId') IS NULL OR EXISTS (SELECT 1 FROM diary_entry
      WHERE id=json_extract(value,'$.guardId') AND revision=json_extract(value,'$.guardRevision') AND deleted=0)) AND
    (NOT json_extract(value,'$.requiresDefaultProfile') OR NOT EXISTS (SELECT 1 FROM diary_entry
      WHERE person=?4 AND kind='profile' AND deleted=0))
  ON CONFLICT(endpoint,notification_key) DO UPDATE SET attempted_at=excluded.attempted_at
    WHERE push_delivery.sent=0 AND push_delivery.attempted_at < ?2-900000
  RETURNING notification_key`;

export async function runDiaryPush({db, config, send, now = Date.now()}: Dependencies) {
  if (!db || !config.NEST_VAPID_PUBLIC_KEY || !config.NEST_VAPID_PRIVATE_KEY || !config.NEST_VAPID_SUBJECT || !config.NEST_COMMENT_AUTHORS) return;
  let mapping: unknown;
  try { mapping = JSON.parse(config.NEST_COMMENT_AUTHORS); } catch { return; }
  if (!mapping || typeof mapping !== "object" || Array.isArray(mapping)) return;
  const people = new Set(Object.keys(mapping).map(email => diaryPersonForEmail(email, config.NEST_COMMENT_AUTHORS)));
  if (!people.has("PersonB") && !people.has("PersonA")) return;
  const today = local(now).slice(0, 10);
  let rules;
  try {
    rules = await db.prepare(`SELECT id, person, at, revision, kind, title, data FROM diary_entry WHERE deleted=0 AND
      (kind='profile' OR (kind='reminder' AND coalesce(json_extract(data,'$.paused'),0)=0) OR
        (kind='symptom' AND json_extract(data,'$.ongoing')=1)) ORDER BY id`)
      .all<Rule>();
  } catch (error) {
    if (error instanceof Error && /no such table: (?:main\.)?diary_entry/i.test(error.message)) return;
    throw error;
  }
  if (!rules.results.length) return;
  const reminders = rules.results.filter(rule => people.has(rule.person));
  const profiles = new Map(reminders.filter(rule => rule.kind === "profile").map(rule => [rule.person, rule]));
  const meals = reminders.some(rule => rule.kind === "reminder" && JSON.parse(rule.data).mode === "afterMeal")
    ? (await db.prepare("SELECT id, person, at, revision FROM diary_entry WHERE kind='meal' AND deleted=0 AND at>=? AND at<=?")
      .bind(shiftDay(today, -3), local(now)).all<Meal>()).results : [];
  const devices = (await db.prepare("SELECT endpoint, author, subscription, created_at FROM push_subscription ORDER BY created_at LIMIT 40").all<Device>()).results;
  const batches: ScheduledNotice[][] = [];
  const groupedBatches = new Map<string, ScheduledNotice[]>();
  for (const rule of reminders) {
    const data = JSON.parse(rule.data);
    const profile = profiles.get(rule.person);
    const occasions = rule.kind === "profile" ? presetOccasions(rule, data, now) : rule.kind === "symptom"
      ? symptomOccasions(rule, data, symptomReminders(profile && JSON.parse(profile.data).symptomReminders), profile, now)
      : diaryOccasions({ ...rule, data }, meals, now);
    for (const occasion of occasions) {
      const key = "notice:" + await pushAttemptId(rule.person, occasion.key, 0);
      if (rule.kind === "reminder" && data.mode === "medication") occasion.medicationNames = [rule.title];
      const notice = { rule, occasion, key };
      const group = occasion.medicationNames ? `medication:${rule.person}:${occasion.due}`
        : rule.kind === "symptom" ? `symptom:${rule.id}:${Math.floor(occasion.due / minute)}` : null;
      if (!group) {
        batches.push([notice]);
        continue;
      }
      let existing = groupedBatches.get(group);
      if (!existing) {
        existing = [];
        groupedBatches.set(group, existing);
        batches.push(existing);
      }
      existing.push(notice);
    }
  }
  let attempts = 0;
  for (const batch of batches) {
    const [{ rule: { person, id, kind }, occasion: { due, medicationNames } }] = batch;
    const symptom = kind === "symptom";
    const recipients = devices.filter(device => device.author === person && device.created_at <= due);
    if (!recipients.length) continue;
    const claimable = [];
    for (const { key, rule, occasion } of batch) {
      const slot = await db.prepare(claimQuota).bind(key, person, today, medicationNames || symptom ? 0 : 1).first();
      const guard = occasion.meal ?? occasion.profile;
      if (slot) claimable.push({ key, ruleId: rule.id, revision: rule.revision,
        guardId: guard?.id, guardRevision: guard?.revision, requiresDefaultProfile: symptom && !occasion.profile });
    }
    if (!claimable.length) continue;
    for (const device of recipients) {
      let subscription;
      try { subscription = parsePushSubscription(JSON.parse(device.subscription)); } catch { continue; }
      if (!subscription || subscription.endpoint !== device.endpoint || (subscription.expirationTime !== null && subscription.expirationTime <= now)) continue;
      const claims = await db.prepare(claimDelivery).bind(device.endpoint, now, JSON.stringify(claimable), person)
        .all<{ notification_key: string }>();
      const claimedKeys = new Set(claims.results.map(row => row.notification_key));
      if (!claimedKeys.size) continue;
      const claimed = batch.filter(event => claimedKeys.has(event.key));
      const bodies = medicationNames ? medicationBodies(claimed) : [symptom
        ? "Dauert dein eingetragenes Symptom noch an?" : "Du hast eine persönliche Erinnerung."];
      let status = 0;
      try {
        for (const [part, body] of bodies.entries()) {
          const tag = claimed.length === 1 && bodies.length === 1 ? claimed[0].key
            : "notice:" + await pushAttemptId(person, JSON.stringify([claimed.map(event => event.key), part]), 0);
          status = await send(subscription, { title: medicationNames ? "Medikamentenerinnerung" : symptom ? "Symptomerinnerung" : "Nuzzle",
            body, tag, url: symptom ? "/?view=diary&symptom=" + encodeURIComponent(id) : "/?view=diary", ...(medicationNames && { medication: true }),
            attemptId:await pushAttemptId(device.endpoint,tag,now) });
          if (status < 200 || status >= 300) break;
        }
      } catch { status = 0; /* Retry after the delivery lease expires. */ }
      await db.prepare("UPDATE push_delivery SET sent=?,last_status=? WHERE endpoint=? AND attempted_at=? AND notification_key IN (SELECT value FROM json_each(?))")
        .bind(status >= 200 && status < 300 ? 1 : 0,status,device.endpoint,now,JSON.stringify([...claimedKeys])).run();
      if (status === 404 || status === 410)
        await db.prepare("DELETE FROM push_subscription WHERE endpoint=? AND author=?").bind(device.endpoint,person).run();
      if (++attempts >= 20) return;
    }
  }
  await db.prepare("DELETE FROM diary_push_event WHERE day < ?").bind(shiftDay(today, -3)).run();
}
