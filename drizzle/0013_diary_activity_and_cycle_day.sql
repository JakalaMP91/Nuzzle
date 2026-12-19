CREATE UNIQUE INDEX diary_cycle_person_day ON diary_cycle_entry(person, starts_on);

CREATE TABLE diary_activity_entry (
  id TEXT PRIMARY KEY NOT NULL,
  person TEXT NOT NULL CHECK (person IN ('PersonB','PersonA')),
  kind TEXT NOT NULL CHECK (kind IN ('sport','treatment')),
  at TEXT NOT NULL,
  title TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  revision INTEGER NOT NULL CHECK (revision > 0),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0,1))
);

CREATE INDEX diary_activity_person_kind_time ON diary_activity_entry(person, kind, at);
