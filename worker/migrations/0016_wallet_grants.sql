CREATE TABLE wallet_grants (
  id INTEGER PRIMARY KEY,
  request TEXT NOT NULL UNIQUE,
  player INTEGER NOT NULL REFERENCES players(id),
  name TEXT NOT NULL,
  created INTEGER NOT NULL,
  coins INTEGER NOT NULL CHECK(coins >= 0),
  diamonds INTEGER NOT NULL CHECK(diamonds >= 0),
  reason TEXT NOT NULL,
  coins_after INTEGER NOT NULL,
  diamonds_after INTEGER NOT NULL,
  CHECK(coins > 0 OR diamonds > 0)
) STRICT;
CREATE INDEX wallet_grants_history ON wallet_grants(player, id DESC);
