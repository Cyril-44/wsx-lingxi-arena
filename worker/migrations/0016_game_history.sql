-- One searchable entry per match, including games without official scores.
CREATE TABLE game_history (
  uuid TEXT PRIMARY KEY,
  ended INTEGER NOT NULL,
  mode TEXT NOT NULL,
  source TEXT NOT NULL,
  arena INTEGER,
  room TEXT,
  seconds INTEGER,
  participants INTEGER,
  capacity INTEGER,
  reason TEXT
);
CREATE INDEX history_time ON game_history(ended DESC,uuid DESC);
CREATE INDEX history_mode ON game_history(mode,ended DESC,uuid DESC);
CREATE TABLE game_members (
  uuid TEXT NOT NULL REFERENCES game_history(uuid),
  player INTEGER NOT NULL REFERENCES players(id),
  slot INTEGER,
  power INTEGER,
  takeover INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(uuid,player)
) WITHOUT ROWID;
CREATE INDEX history_player ON game_members(player,uuid);

INSERT INTO game_history(uuid,ended,mode,source,seconds,participants)
SELECT uuid,ended,mode,'server',seconds,participants FROM mode_sessions;
INSERT INTO game_history(uuid,ended,mode,source,arena)
SELECT uuid,max(played),mode,
  CASE WHEN max(verified)=1 THEN 'server' WHEN uuid LIKE 'auto:%' THEN 'auto'
       WHEN uuid LIKE 'rtc:%' THEN 'rtc' ELSE 'legacy' END,arena
FROM matches GROUP BY uuid
ON CONFLICT(uuid) DO UPDATE SET arena=excluded.arena;
INSERT INTO game_members(uuid,player,power) SELECT uuid,player,power FROM matches;
INSERT OR IGNORE INTO game_members(uuid,player)
SELECT d.uuid,d.a FROM duels d JOIN game_history h USING(uuid)
UNION ALL SELECT d.uuid,d.b FROM duels d JOIN game_history h USING(uuid);
UPDATE game_members SET slot=d.slot FROM direct_seats d
WHERE d.uuid=game_members.uuid AND d.player=game_members.player;

-- Score writers insert within a transaction. Keep the archive in that transaction,
-- including later reports from another device for the same direct game.
CREATE TRIGGER history_session AFTER INSERT ON mode_sessions BEGIN
  INSERT OR IGNORE INTO game_history(uuid,ended,mode,source,seconds,participants)
  VALUES(NEW.uuid,NEW.ended,NEW.mode,'server',NEW.seconds,NEW.participants);
END;
CREATE TRIGGER history_score AFTER INSERT ON matches BEGIN
  INSERT INTO game_history(uuid,ended,mode,source,arena) VALUES(
    NEW.uuid,NEW.played,NEW.mode,
    CASE WHEN NEW.verified=1 THEN 'server' WHEN NEW.uuid LIKE 'auto:%' THEN 'auto'
         WHEN NEW.uuid LIKE 'rtc:%' THEN 'rtc' ELSE 'legacy' END,NEW.arena)
  ON CONFLICT(uuid) DO UPDATE SET arena=coalesce(game_history.arena,excluded.arena);
  INSERT INTO game_members(uuid,player,power) VALUES(NEW.uuid,NEW.player,NEW.power)
  ON CONFLICT(uuid,player) DO NOTHING;
END;
