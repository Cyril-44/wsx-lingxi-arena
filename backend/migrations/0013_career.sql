ALTER TABLE matches ADD COLUMN team INTEGER;
ALTER TABLE matches ADD COLUMN feat INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN rated INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN delta INTEGER NOT NULL DEFAULT 0;
CREATE INDEX matches_opponents ON matches(uuid,team) WHERE verified=1;
CREATE INDEX matches_power ON matches(power,player) WHERE verified=1;
CREATE TABLE seasons (
  player INTEGER NOT NULL REFERENCES players(id),
  season TEXT NOT NULL,
  points INTEGER NOT NULL,
  peak INTEGER NOT NULL,
  games INTEGER NOT NULL,
  PRIMARY KEY (player,season)
);
CREATE TABLE friends (
  owner INTEGER NOT NULL REFERENCES players(id),
  player INTEGER NOT NULL REFERENCES players(id),
  PRIMARY KEY(owner,player),
  CHECK(owner<>player)
);
