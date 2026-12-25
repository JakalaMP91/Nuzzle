import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// One private household. Updates use a revision as an optimistic lock.
export const household = sqliteTable("household", {
  id: integer("id").primaryKey(),
  revision: integer("revision").notNull(),
  data: text("data").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const householdImage = sqliteTable("household_image", {
  id: text("id").primaryKey(),
  content: text("content").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const householdActivity = sqliteTable("household_activity", {
  source: text("source").notNull(),
  revision: integer("revision").notNull(),
  day: text("day").notNull(),
  kind: text("kind").notNull(),
  count: integer("count").notNull(),
  names: text("names").notNull(),
}, table => [
  primaryKey({ columns: [table.source, table.revision, table.kind] }),
  index("household_activity_day").on(table.day, table.kind, table.revision),
]);

export const coffeeCollection = sqliteTable("coffee_collection", {
  id: integer("id").primaryKey(),
  revision: integer("revision").notNull(),
  data: text("data").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const diaryEntry = sqliteTable("diary_entry", {
  id: text("id").primaryKey(),
  person: text("person").notNull(),
  kind: text("kind").notNull(),
  at: text("at").notNull(),
  title: text("title").notNull(),
  data: text("data").notNull(),
  revision: integer("revision").notNull(),
  createdBy: text("created_by").notNull(),
  deleted: integer("deleted").notNull().default(0),
  uniqueKey: text("unique_key"),
}, table => [
  index("diary_person_kind_time").on(table.person, table.kind, table.at),
  uniqueIndex("diary_unique_state").on(table.person, table.kind, table.uniqueKey).where(sql`${table.deleted} = 0`),
  index("diary_meal_group").on(table.person, sql`COALESCE(json_extract(${table.data}, '$.groupId'), ${table.id})`)
    .where(sql`${table.kind} = 'meal' AND ${table.deleted} = 0`),
]);

export const diarySharing = sqliteTable("diary_sharing", {
  person: text("person").primaryKey(),
  shared: text("shared").notNull(),
  allowPartnerMeals: integer("allow_partner_meals").notNull(),
  allowPartnerMedications: integer("allow_partner_medications").notNull().default(1),
  allowPartnerSymptoms: integer("allow_partner_symptoms").notNull().default(0),
  revision: integer("revision").notNull(),
});

export const diaryPushEvent = sqliteTable("diary_push_event", {
  occasion: text("occasion").primaryKey(),
  person: text("person").notNull(),
  day: text("day").notNull(),
  countsTowardLimit: integer("counts_toward_limit").notNull(),
}, table => [index("diary_push_quota").on(table.person, table.day, table.countsTowardLimit)]);

export const diaryCycleSettings = sqliteTable("diary_cycle_settings", {
  person: text("person").primaryKey(),
  enabled: integer("enabled", { mode: "boolean" }).notNull(),
  revision: integer("revision").notNull(),
});

export const diaryStoolEntry = sqliteTable("diary_stool_entry", {
  id: text("id").primaryKey(),
  person: text("person").notNull(),
  at: text("at").notNull(),
  data: text("data").notNull(),
  revision: integer("revision").notNull(),
  deleted: integer("deleted").notNull().default(0),
}, table => [index("diary_stool_person_time").on(table.person, table.at)]);

export const diaryActivityEntry = sqliteTable("diary_activity_entry", {
  id: text("id").primaryKey(),
  person: text("person").notNull(),
  kind: text("kind").notNull(),
  at: text("at").notNull(),
  title: text("title").notNull(),
  data: text("data").notNull(),
  revision: integer("revision").notNull(),
  deleted: integer("deleted").notNull().default(0),
}, table => [index("diary_activity_person_kind_time").on(table.person, table.kind, table.at)]);

export const diaryCycleEntry = sqliteTable("diary_cycle_entry", {
  person: text("person").notNull(),
  id: text("id").notNull(),
  kind: text("kind").notNull(),
  startsOn: text("starts_on").notNull(),
  endsOn: text("ends_on"),
  flow: text("flow"),
  symptoms: text("symptoms").notNull(),
  note: text("note").notNull(),
  revision: integer("revision").notNull(),
}, table => [
  primaryKey({ columns: [table.person, table.id] }),
  index("diary_cycle_person_start").on(table.person, table.startsOn),
  uniqueIndex("diary_cycle_person_kind_day").on(table.person, table.kind, table.startsOn),
  uniqueIndex("diary_cycle_person_day").on(table.person, table.startsOn),
]);

// Private 3D model, split into base64 parts below D1's row size limit.
export const dashboardModelChunk = sqliteTable("dashboard_model_chunk", {
  modelId: text("model_id").notNull(),
  part: integer("part").notNull(),
  content: text("content").notNull(),
}, table => [primaryKey({ columns: [table.modelId, table.part] })]);

export const dashboardState = sqliteTable("dashboard_state", {
  id: integer("id").primaryKey(),
  revision: integer("revision").notNull(),
  model: text("model"),
  anchors: text("anchors").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
