CREATE TABLE direct_seats (
  uuid TEXT NOT NULL,
  player INTEGER NOT NULL REFERENCES players(id),
  slot INTEGER NOT NULL,
  mode TEXT NOT NULL,
  arena INTEGER NOT NULL,
  power INTEGER NOT NULL,
  started INTEGER NOT NULL,
  outcome TEXT,
  PRIMARY KEY (uuid,player)
);
CREATE INDEX direct_expiry ON direct_seats(started);
