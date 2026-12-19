CREATE TABLE diary_entry (
  id TEXT PRIMARY KEY NOT NULL,
  person TEXT NOT NULL CHECK (person IN ('PersonB','PersonA')),
  kind TEXT NOT NULL CHECK (kind IN ('meal','symptom','stress','sleep','medication','checkin','profile','reminder','analysis')),
  at TEXT NOT NULL,
  title TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  revision INTEGER NOT NULL CHECK (revision > 0),
  created_by TEXT NOT NULL CHECK (created_by IN ('PersonB','PersonA')),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0,1)),
  unique_key TEXT
);
CREATE INDEX diary_person_kind_time ON diary_entry(person, kind, at);
CREATE UNIQUE INDEX diary_unique_state ON diary_entry(person, kind, unique_key) WHERE deleted = 0;

CREATE TABLE diary_sharing (
  person TEXT PRIMARY KEY NOT NULL CHECK (person IN ('PersonB','PersonA')),
  shared TEXT NOT NULL CHECK (json_valid(shared)),
  allow_partner_meals INTEGER NOT NULL CHECK (allow_partner_meals IN (0,1)),
  revision INTEGER NOT NULL CHECK (revision > 0)
);

-- One slot per person/occasion, shared by every registered device.
CREATE TABLE diary_push_event (
  occasion TEXT PRIMARY KEY NOT NULL,
  person TEXT NOT NULL,
  day TEXT NOT NULL,
  counts_toward_limit INTEGER NOT NULL
);
CREATE INDEX diary_push_quota ON diary_push_event(person, day, counts_toward_limit);
