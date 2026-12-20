CREATE TABLE players (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL UNIQUE COLLATE NOCASE,
 salt TEXT NOT NULL,
 verifier TEXT NOT NULL,
 disabled INTEGER NOT NULL DEFAULT 0,
 created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE matches (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 player INTEGER NOT NULL REFERENCES players(id),
 uuid TEXT NOT NULL,
 played INTEGER NOT NULL,
 mode TEXT NOT NULL,
 arena INTEGER NOT NULL,
 power INTEGER NOT NULL,
 online INTEGER NOT NULL,
 won INTEGER NOT NULL,
 mvp INTEGER NOT NULL,
 kills INTEGER NOT NULL,
 deaths INTEGER NOT NULL,
 assists INTEGER NOT NULL,
 damage INTEGER NOT NULL,
 rank INTEGER NOT NULL,
 UNIQUE(player,uuid)
);
--> statement-breakpoint
CREATE INDEX matches_player_id ON matches(player,id DESC);
--> statement-breakpoint
CREATE TABLE throttle (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX throttle_expiry ON throttle(expires);
