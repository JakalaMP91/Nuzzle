CREATE TABLE dashboard_model_chunk (
  model_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  content TEXT NOT NULL,
  PRIMARY KEY (model_id, part)
);

CREATE TABLE dashboard_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  model TEXT,
  anchors TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT INTO dashboard_state (id, revision, model, anchors, updated_at) VALUES (1, 0, NULL, '[]', 0);
