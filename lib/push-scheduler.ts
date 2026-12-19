import { taskOccurrence } from "./task-completion.ts";
import { pushAttemptId } from "./push-correlation.ts";
import { parseHouseholdData } from "./household-data.ts";
import { taskNotificationAt, type ReminderTask } from "./task-reminders.ts";
import { parsePushSubscription, type StoredPushSubscription } from "./push-subscription.ts";
import { pushConfigured, type PushConfig, type NestPushMessage } from "./push-send.ts";

type SubscriptionRow = { endpoint: string; author: string; subscription: string; created_at: number; reminder_time: string; shopping_enabled: number; shopping_since: number };
type Dependencies = { db?: Pick<D1Database, "prepare">; config: PushConfig; send: (subscription: StoredPushSubscription, message: NestPushMessage) => Promise<number>; now?: number };
export function reminderForDevice(task: ReminderTask, author: string, subscribedAt: number, now: number, defaultTime = "08:00") {
  const person = task.assignee === "Ich" ? "PersonB" : task.assignee === "Partner" ? "PersonA" : task.assignee;
  if ((person !== "Gemeinsam" && person !== author) || (task.dueDate && task.reminderMinutes === -1)) return null;
  const due = taskNotificationAt(task, defaultTime, now);
  if (task.done || due === null || due < subscribedAt || now - due > 86400_000) return null;
  // Push lead time is independent of the visual warning on the due date.
  const minutes = task.dueDate ? task.reminderMinutes ?? 0 : 0;
  const state = now >= due ? "overdue" : minutes > 0 && now >= due - minutes * 60_000 ? "upcoming" : null;
  if (state === null) return null;
  return { key: `${task.id}:${due}:${task.dueDate ? task.reminderMinutes ?? 0 : "daily"}:${state}`, state, due };
}

type NewTask = ReminderTask & { createdAt?: number; createdBy?: string; comments?: { id: string; author?: string; createdAt?: string; pushEligible?: boolean }[] };
export function taskCreationNotifications(tasks: NewTask[], viewer: string, subscribedAt: number, now: number) {
  return tasks.filter((task) => {
    const assigned = task.assignee === "Ich" ? "PersonB" : task.assignee === "Partner" ? "PersonA" : task.assignee;
    return !task.done && (assigned === viewer || assigned === "Gemeinsam") && (task.createdBy === "PersonB" || task.createdBy === "PersonA") && task.createdBy !== viewer && typeof task.createdAt === "number" && Number.isFinite(task.createdAt) && task.createdAt > subscribedAt && task.createdAt <= now && task.createdAt >= now - 86400_000;
  });
}

export function taskCommentNotifications(tasks: NewTask[], viewer: string, subscribedAt: number, now: number) {
  return tasks.flatMap(task => (Array.isArray(task.comments) ? task.comments : []).filter(comment => {
    if (!comment || typeof comment !== "object") return false;
    const at = typeof comment.createdAt === "string" ? Date.parse(comment.createdAt) : NaN;
    return comment.pushEligible === true && typeof comment.id === "string" && comment.id.length > 0 && (comment.author === "PersonB" || comment.author === "PersonA") && comment.author !== viewer && (viewer === "PersonB" || viewer === "PersonA") && Number.isFinite(at) && at > subscribedAt && at <= now && at >= now - 86400_000;
  }).map(comment => ({ task, comment })));
}

type ShoppingItem = { id: number; name: string; addedAt?: number; createdBy?: string };
type Purchase = { id: string; item: ShoppingItem; checkedAt: number; actor?: string };
const quietPeriod = 5 * 60_000;
export function shoppingNotifications(data: { items: unknown[]; purchaseHistory: unknown[] }, viewer: string, since: number, now: number) {
  const eligible = (at: number, actor?: string) => Number.isFinite(at) && at > since && at <= now && at >= now - 86400_000 && (actor === "PersonB" || actor === "PersonA") && actor !== viewer;
  const additions = (data.items as ShoppingItem[]).filter(item => eligible(item.addedAt ?? 0, item.createdBy));
  const added = additions.some(item => (item.addedAt ?? 0) > now - quietPeriod)
    ? [] : additions.map(item => ({ key: `shopping-add:${item.id}`, name: item.name }));
  const purchased = (data.purchaseHistory as Purchase[]).filter(record =>
    eligible(record.checkedAt, record.actor) && record.checkedAt <= now - quietPeriod &&
    record.checkedAt - (record.item.addedAt ?? (record.item.id > 946684800000 ? record.item.id : 0)) >= quietPeriod
  ).map(record => ({ key: `shopping-bought:${record.id}`, name: record.item.name }));
  return { added, purchased };
}

// Scheduled events run independently of browser tabs and Access sessions.
// Only the authenticated subscription API can register notification recipients.
export async function runTaskPush({ db, config, send, now = Date.now() }: Dependencies) {
  if (!db || !pushConfigured(config)) return;
  const row = await db.prepare("SELECT data FROM household WHERE id = 1").first<{ data: string }>();
  if (!row) return;
  const data = parseHouseholdData(JSON.parse(row.data));
  if (!data) return;
  const allTasks = data.tasks as NewTask[];
  const tasks = allTasks.filter((task) => !task.done && (task.dueDate || task.remindUndated));
  const devices = await db.prepare("SELECT endpoint, author, subscription, created_at, reminder_time, shopping_enabled, shopping_since FROM push_subscription ORDER BY created_at LIMIT 40").all<SubscriptionRow>();
  let attempts = 0;
  for (const device of devices.results) {
    let subscription: StoredPushSubscription | null = null;
    try { subscription = parsePushSubscription(JSON.parse(device.subscription)); } catch { /* Discard malformed or obsolete subscriptions below. */ }
    if (!subscription || (subscription.expirationTime !== null && subscription.expirationTime < now)) {
      await db.prepare("DELETE FROM push_subscription WHERE endpoint = ?").bind(device.endpoint).run();
      continue;
    }
    if (device.shopping_enabled) {
      const { added, purchased } = shoppingNotifications(data, device.author, Math.max(device.created_at, device.shopping_since), now);
      const batches = [...(added.length ? [added] : []), ...purchased.map(event => [event])];
      for (const batch of batches) {
        const claims = await db.prepare(`INSERT INTO push_delivery (endpoint, notification_key, attempted_at, sent)
          SELECT ?, value, ?, 0 FROM json_each(?) WHERE 1
          ON CONFLICT(endpoint, notification_key) DO UPDATE SET attempted_at = excluded.attempted_at
          WHERE push_delivery.sent = 0 AND push_delivery.attempted_at < ? RETURNING notification_key`)
          .bind(device.endpoint, now, JSON.stringify(batch.map(event => event.key)), now - 15 * 60_000).all<{ notification_key: string }>();
        if (!claims.results.length) continue;
        const claimedKeys = new Set(claims.results.map(claim => claim.notification_key));
        const pending = batch.filter(event => claimedKeys.has(event.key));
        const key = pending[0].key;
        const title = key.startsWith("shopping-bought:") ? "Nuzzle · Eingekauft" :
          pending.length === 1 ? "Nuzzle · Neuer Einkaufsposten" : `Nuzzle · ${pending.length} neue Einkaufsposten`;
        const body = pending.map(event => event.name).join(", ").slice(0, 160);
        let status = 0;
        try { status = await send(subscription, { title, body, tag: key, url: "/?view=shopping", attemptId: await pushAttemptId(device.endpoint, key, now) }); } catch { /* Retry after lease. */ }
        attempts++;
        await db.prepare(`UPDATE push_delivery SET sent = ?, last_status = ? WHERE endpoint = ? AND attempted_at = ?
          AND notification_key IN (SELECT value FROM json_each(?))`)
          .bind(status >= 200 && status < 300 ? 1 : 0, status, device.endpoint, now, JSON.stringify(pending.map(event => event.key))).run();
        if (status === 404 || status === 410) { await db.prepare("DELETE FROM push_subscription WHERE endpoint = ?").bind(device.endpoint).run(); subscription = null; break; }
        if (attempts >= 20) return;
      }
    }
    if (!subscription) continue;
    for (const task of taskCreationNotifications(allTasks, device.author, device.created_at, now)) {
      const key = `task-created:${task.id}`;
      const claim = await db.prepare("INSERT INTO push_delivery (endpoint, notification_key, attempted_at, sent) VALUES (?, ?, ?, 0) ON CONFLICT(endpoint, notification_key) DO UPDATE SET attempted_at = excluded.attempted_at WHERE push_delivery.sent = 0 AND push_delivery.attempted_at < ? RETURNING notification_key").bind(device.endpoint, key, now, now - 15 * 60_000).first();
      if (!claim) continue;
      let status = 0;
      try { status = await send(subscription, { title: "Nuzzle · Neue Aufgabe", body: task.title.slice(0, 160), tag: key, url: `/?view=tasks&task=${task.id}`, taskId: task.id, attemptId: await pushAttemptId(device.endpoint, key, now) }); } catch { /* Retry after lease. */ }
      attempts++;
      await db.prepare("UPDATE push_delivery SET sent = ?, last_status = ? WHERE endpoint = ? AND notification_key = ?").bind(status >= 200 && status < 300 ? 1 : 0, status, device.endpoint, key).run();
      if (status === 404 || status === 410) { await db.prepare("DELETE FROM push_subscription WHERE endpoint = ?").bind(device.endpoint).run(); subscription = null; break; }
      if (attempts >= 20) return;
    }
    if (!subscription) continue;
    for (const { task, comment } of taskCommentNotifications(allTasks, device.author, device.created_at, now)) {
      const key = `task-comment:${task.id}:${comment.id}`;
      const claim = await db.prepare("INSERT INTO push_delivery (endpoint, notification_key, attempted_at, sent) VALUES (?, ?, ?, 0) ON CONFLICT(endpoint, notification_key) DO UPDATE SET attempted_at = excluded.attempted_at WHERE push_delivery.sent = 0 AND push_delivery.attempted_at < ? RETURNING notification_key").bind(device.endpoint, key, now, now - 15 * 60_000).first();
      if (!claim) continue;
      let status = 0;
      try { status = await send(subscription, { title: "Nuzzle · Neuer Kommentar", body: task.title.slice(0, 160), tag: key, url: `/?view=tasks&task=${task.id}`, taskId: task.id, attemptId: await pushAttemptId(device.endpoint, key, now) }); } catch { /* Retry after lease. */ }
      attempts++;
      await db.prepare("UPDATE push_delivery SET sent = ?, last_status = ? WHERE endpoint = ? AND notification_key = ?").bind(status >= 200 && status < 300 ? 1 : 0, status, device.endpoint, key).run();
      if (status === 404 || status === 410) { await db.prepare("DELETE FROM push_subscription WHERE endpoint = ?").bind(device.endpoint).run(); subscription = null; break; }
      if (attempts >= 20) return;
    }
    if (!subscription) continue;
    const snoozes = await db.prepare("SELECT task_id, occurrence, notify_at FROM task_snooze WHERE endpoint = ? AND notify_at <= ? ORDER BY notify_at LIMIT 20").bind(device.endpoint, now).all<{ task_id: number; occurrence: string; notify_at: number }>();
    for (const snooze of snoozes.results) {
      const task = allTasks.find(entry => entry.id === snooze.task_id && !entry.done && taskOccurrence(entry) === snooze.occurrence);
      if (!task) { await db.prepare("DELETE FROM task_snooze WHERE endpoint = ? AND task_id = ? AND notify_at = ?").bind(device.endpoint, snooze.task_id, snooze.notify_at).run(); continue; }
      const key = `task-snooze:${task.id}:${snooze.notify_at}`;
      const claim = await db.prepare("INSERT INTO push_delivery (endpoint, notification_key, attempted_at, sent) VALUES (?, ?, ?, 0) ON CONFLICT(endpoint, notification_key) DO UPDATE SET attempted_at = excluded.attempted_at WHERE push_delivery.sent = 0 AND push_delivery.attempted_at < ? RETURNING notification_key").bind(device.endpoint, key, now, now - 15 * 60_000).first();
      if (!claim) continue;
      let status = 0;
      try { status = await send(subscription, { title: task.dueDate ? "Nuzzle · Aufgabe fällig" : "Nuzzle · Erinnerung", body: task.title.slice(0, 160), tag: `nest-task-${task.id}`, url: `/?view=tasks&task=${task.id}`, taskId: task.id, occurrence: snooze.occurrence, actions: true, attemptId: await pushAttemptId(device.endpoint, key, now) }); } catch { /* Retry after lease. */ }
      attempts++;
      await db.prepare("UPDATE push_delivery SET sent = ?, last_status = ? WHERE endpoint = ? AND notification_key = ?").bind(status >= 200 && status < 300 ? 1 : 0, status, device.endpoint, key).run();
      if (status >= 200 && status < 300 || status === 404 || status === 410) await db.prepare("DELETE FROM task_snooze WHERE endpoint = ? AND task_id = ? AND notify_at = ?").bind(device.endpoint, task.id, snooze.notify_at).run();
      if (status === 404 || status === 410) { await db.prepare("DELETE FROM push_subscription WHERE endpoint = ?").bind(device.endpoint).run(); subscription = null; break; }
      if (attempts >= 20) return;
    }
    if (!subscription) continue;
    for (const task of tasks) {
      const reminder = reminderForDevice(task, device.author, device.created_at, now, device.reminder_time);
      if (!reminder) continue;
      // A chosen snooze also suppresses a regular reminder during that wait.
      const waiting = await db.prepare("SELECT 1 AS present FROM task_snooze WHERE endpoint = ? AND task_id = ? AND occurrence = ? AND notify_at > ?").bind(device.endpoint, task.id, taskOccurrence(task), now).first();
      if (waiting) continue;
      const snoozed = await db.prepare("SELECT 1 AS present FROM push_delivery WHERE endpoint = ? AND notification_key LIKE ? AND sent = 1 AND attempted_at >= ? LIMIT 1").bind(device.endpoint, `task-snooze:${task.id}:%`, reminder.due).first();
      if (snoozed) continue;
      // Atomic lease prevents overlapping cron invocations from sending twice.
      // A failed request is retried after fifteen minutes. Once delivered to the
      // push service, the reminder remains marked sent for this device/term.
      const claim = await db.prepare("INSERT INTO push_delivery (endpoint, notification_key, attempted_at, sent) VALUES (?, ?, ?, 0) ON CONFLICT(endpoint, notification_key) DO UPDATE SET attempted_at = excluded.attempted_at WHERE push_delivery.sent = 0 AND push_delivery.attempted_at < ? RETURNING notification_key")
        .bind(device.endpoint, reminder.key, now, now - 15 * 60_000).first();
      if (!claim) continue;
      const message = { title: !task.dueDate ? "Nuzzle · Erinnerung" : reminder.state === "overdue" ? "Nuzzle · Aufgabe fällig" : "Nuzzle · Aufgabe bald fällig", body: task.title.slice(0, 160), tag: `nest-task-${task.id}`, url: `/?view=tasks&task=${task.id}`, taskId: task.id, occurrence: taskOccurrence(task), actions: reminder.state === "overdue", attemptId: await pushAttemptId(device.endpoint, reminder.key, now) };
      let status = 0;
      try { status = await send(subscription, message); } catch { /* Retry after the lease expires; do not log subscription secrets. */ }
      attempts++;
      await db.prepare("UPDATE push_delivery SET sent = ?, last_status = ? WHERE endpoint = ? AND notification_key = ?").bind(status >= 200 && status < 300 ? 1 : 0, status, device.endpoint, reminder.key).run();
      if (status === 404 || status === 410) {
        await db.prepare("DELETE FROM push_subscription WHERE endpoint = ?").bind(device.endpoint).run();
        break;
      }
      if (attempts >= 20) return;
    }
  }
  await db.prepare("DELETE FROM task_snooze WHERE endpoint NOT IN (SELECT endpoint FROM push_subscription)").run();
  await db.prepare("DELETE FROM push_delivery WHERE attempted_at < ? OR endpoint NOT IN (SELECT endpoint FROM push_subscription)").bind(now - 30 * 86400_000).run();
}
