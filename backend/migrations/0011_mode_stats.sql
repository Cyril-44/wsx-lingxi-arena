-- 常驻服每局仅一条。旧战绩可还原参与人数，无法还原对战时长。
CREATE TABLE mode_sessions (
  uuid TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  ended INTEGER NOT NULL,
  participants INTEGER NOT NULL,
  seconds INTEGER
);
INSERT INTO mode_sessions(uuid, mode, ended, participants)
SELECT uuid, mode, max(played), count(DISTINCT player)
FROM matches WHERE verified=1 GROUP BY uuid;
CREATE INDEX mode_sessions_ended ON mode_sessions(ended);
