-- Only the current game, deleted with its login session.
ALTER TABLE sessions ADD COLUMN activity TEXT;
ALTER TABLE sessions ADD COLUMN activity_power INTEGER;
ALTER TABLE sessions ADD COLUMN activity_revision INTEGER NOT NULL DEFAULT 0;
