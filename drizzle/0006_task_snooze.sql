CREATE TABLE IF NOT EXISTS task_snooze (
  endpoint TEXT NOT NULL,
  task_id INTEGER NOT NULL,
  occurrence TEXT NOT NULL,
  notify_at INTEGER NOT NULL,
  PRIMARY KEY (endpoint, task_id)
);
