CREATE TABLE IF NOT EXISTS game_presence (
  salt TEXT NOT NULL, token TEXT NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY(salt,token)
);
