-- One row per player. id is a random token made in the player's browser; it is never returned
-- by the API and is what lets a player update or remove their own row.
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  cleared INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS players_by_score ON players (score DESC, updated_at ASC);
