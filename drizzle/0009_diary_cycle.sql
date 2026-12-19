CREATE TABLE diary_cycle_settings (
  person TEXT PRIMARY KEY NOT NULL CHECK (person IN ('PersonB','PersonA')),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  revision INTEGER NOT NULL CHECK (revision > 0)
);

CREATE TABLE diary_cycle_entry (
  person TEXT NOT NULL CHECK (person IN ('PersonB','PersonA')),
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('period','spotting')),
  starts_on TEXT NOT NULL,
  ends_on TEXT CHECK (ends_on IS NULL OR (kind = 'period' AND ends_on >= starts_on)),
  flow TEXT CHECK (flow IS NULL OR (kind = 'period' AND flow IN ('light','medium','heavy'))),
  symptoms TEXT NOT NULL CHECK (json_valid(symptoms) AND json_type(symptoms) = 'array'),
  note TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  PRIMARY KEY (person, id)
);
CREATE INDEX diary_cycle_person_start ON diary_cycle_entry(person, starts_on);
