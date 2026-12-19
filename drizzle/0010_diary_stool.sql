CREATE TABLE diary_stool_entry (
  id TEXT PRIMARY KEY NOT NULL,
  person TEXT NOT NULL CHECK (person IN ('PersonB','PersonA')),
  at TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  revision INTEGER NOT NULL CHECK (revision > 0),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0,1))
);
CREATE INDEX diary_stool_person_time ON diary_stool_entry(person, at);
