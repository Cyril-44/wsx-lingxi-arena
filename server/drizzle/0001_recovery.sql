ALTER TABLE players ADD COLUMN recovery_hash TEXT;
--> statement-breakpoint
ALTER TABLE players ADD COLUMN reset_hash TEXT;
--> statement-breakpoint
ALTER TABLE players ADD COLUMN reset_until INTEGER;
