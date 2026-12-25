CREATE TABLE sessions(hash TEXT PRIMARY KEY, player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE, seen INTEGER NOT NULL);
CREATE INDEX sessions_player ON sessions(player,seen);
CREATE TRIGGER revoke_sessions AFTER UPDATE OF disabled,verifier,name ON players BEGIN
  DELETE FROM sessions WHERE player=NEW.id;
END;
ALTER TABLE character_cards ADD COLUMN tag TEXT;
