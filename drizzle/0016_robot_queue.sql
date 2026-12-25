CREATE TABLE robot_queue (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  content TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT INTO robot_queue (id, revision, content, updated_at) VALUES (1, 0, '{"jobs":[],"hold":null,"current":null,"since":0}', 0);
