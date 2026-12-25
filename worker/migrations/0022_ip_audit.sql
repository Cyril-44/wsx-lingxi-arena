-- Only successful credential events. Do not persist credentials or request bodies.
CREATE TABLE ip_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  event TEXT NOT NULL,
  ip TEXT,
  country TEXT,
  region TEXT,
  city TEXT
);
CREATE INDEX ip_audit_history ON ip_audit(player, id DESC);
CREATE INDEX ip_audit_expiry ON ip_audit(created);
