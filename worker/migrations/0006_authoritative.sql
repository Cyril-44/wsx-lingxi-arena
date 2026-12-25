ALTER TABLE matches ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
CREATE INDEX matches_verified ON matches(player,verified);
CREATE TABLE violations (
  player INTEGER NOT NULL REFERENCES players(id),
  reason TEXT NOT NULL,
  minute INTEGER NOT NULL,
  hits INTEGER NOT NULL,
  PRIMARY KEY(player,reason,minute)
);
CREATE INDEX violations_time ON violations(minute);
ALTER TABLE players ADD COLUMN banned_until INTEGER NOT NULL DEFAULT 0;
