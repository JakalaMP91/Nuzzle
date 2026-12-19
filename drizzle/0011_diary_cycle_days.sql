CREATE UNIQUE INDEX IF NOT EXISTS diary_cycle_person_kind_day ON diary_cycle_entry(person, kind, starts_on);

CREATE TRIGGER IF NOT EXISTS diary_cycle_single_day_insert
BEFORE INSERT ON diary_cycle_entry WHEN NEW.ends_on > NEW.starts_on
BEGIN
  SELECT RAISE(ABORT, 'Cycle entries are single days');
END;

CREATE TRIGGER IF NOT EXISTS diary_cycle_single_day_update
BEFORE UPDATE OF starts_on, ends_on ON diary_cycle_entry WHEN NEW.ends_on > NEW.starts_on
BEGIN
  SELECT RAISE(ABORT, 'Cycle entries are single days');
END;

WITH RECURSIVE remaining_days(person, day, last_day, flow) AS (
  SELECT person, date(starts_on, '+1 day'), ends_on, flow
  FROM diary_cycle_entry WHERE kind = 'period' AND ends_on > starts_on
  UNION ALL
  SELECT person, date(day, '+1 day'), last_day, flow FROM remaining_days WHERE day < last_day
)
INSERT INTO diary_cycle_entry(person, id, kind, starts_on, flow, symptoms, note, revision)
SELECT person, lower(hex(randomblob(16))), 'period', day, flow, '[]', '', 1 FROM remaining_days WHERE day IS NOT NULL
ON CONFLICT(person, kind, starts_on) DO NOTHING;

UPDATE diary_cycle_entry SET ends_on = NULL, revision = revision + 1 WHERE ends_on IS NOT NULL;
