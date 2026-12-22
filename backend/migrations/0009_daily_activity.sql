-- 北京时间自然日。首行记录统计开始日，避免把上线前的日期显示为零。
CREATE TABLE daily_activity (
  day INTEGER PRIMARY KEY,
  active INTEGER NOT NULL DEFAULT 0
);
INSERT INTO daily_activity(day) VALUES ((unixepoch() + 28800) / 86400);

ALTER TABLE players ADD COLUMN last_active_day INTEGER;
CREATE TRIGGER count_daily_activity AFTER UPDATE OF last_active_day ON players
WHEN NEW.last_active_day IS NOT NULL AND
     (OLD.last_active_day IS NULL OR OLD.last_active_day < NEW.last_active_day)
BEGIN
  INSERT INTO daily_activity(day, active) VALUES (NEW.last_active_day, 1)
  ON CONFLICT(day) DO UPDATE SET active = active + 1;
END;
