-- Existing accounts start with no rows. Safe to run manually before the automatic migration.
CREATE TABLE IF NOT EXISTS training_progress (
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  chapter TEXT NOT NULL CHECK (chapter IN ('basics','solo','bomb','tower','spy','freight')),
  step INTEGER NOT NULL CHECK (step >= 0),
  skipped INTEGER NOT NULL CHECK (skipped IN (0,1)),
  played INTEGER NOT NULL CHECK (played IN (0,1)),
  PRIMARY KEY (player, chapter)
);
