-- One independent input profile per player and device class.
CREATE TABLE player_controls (
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  device TEXT NOT NULL CHECK (device IN ('keyboard','touch')),
  settings TEXT NOT NULL CHECK (json_valid(settings)),
  PRIMARY KEY (player,device)
) STRICT, WITHOUT ROWID;
