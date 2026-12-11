CREATE TABLE room (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL,
  state TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO room (id, version, state) VALUES (1, 0, 'null');
