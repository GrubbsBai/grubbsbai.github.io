CREATE TABLE IF NOT EXISTS game_rooms (
  code TEXT PRIMARY KEY, salt TEXT NOT NULL, version INTEGER NOT NULL, touched INTEGER NOT NULL,
  mode TEXT NOT NULL, phase TEXT NOT NULL, player_count INTEGER NOT NULL, state TEXT NOT NULL
);
--> statement-breakpoint
INSERT OR IGNORE INTO game_rooms
  SELECT json_extract(state,'$.code'), json_extract(state,'$.salt'), version, json_extract(state,'$.touched'),
  json_extract(state,'$.mode'), json_extract(state,'$.phase'), json_array_length(state,'$.players'), state
  FROM room WHERE id=1 AND json_type(state)='object';
