-- 在启动迁移的事务中扩展章节约束，完整保留已有进度和账号外键。
CREATE TABLE training_progress_next (
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  chapter TEXT NOT NULL CHECK (chapter IN ('basics','solo','bomb','tower','spy','freight','duel')),
  step INTEGER NOT NULL CHECK (step >= 0),
  skipped INTEGER NOT NULL CHECK (skipped IN (0,1)),
  played INTEGER NOT NULL CHECK (played IN (0,1)),
  PRIMARY KEY (player, chapter)
);
INSERT INTO training_progress_next (player, chapter, step, skipped, played)
  SELECT player, chapter, step, skipped, played FROM training_progress;
DROP TABLE training_progress;
ALTER TABLE training_progress_next RENAME TO training_progress;
