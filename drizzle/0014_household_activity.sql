CREATE TABLE household_activity (
  source TEXT NOT NULL,
  revision INTEGER NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL,
  names TEXT NOT NULL,
  PRIMARY KEY (source, revision, kind)
);

CREATE INDEX household_activity_day ON household_activity (day, kind, revision);
