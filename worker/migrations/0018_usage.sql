CREATE INDEX sessions_seen ON sessions(seen,player);
DROP INDEX sessions_player;
CREATE INDEX sessions_player ON sessions(player);
ALTER TABLE players ADD COLUMN online_until INTEGER;
