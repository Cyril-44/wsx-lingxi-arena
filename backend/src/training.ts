import type { Database } from './database';
import type { Checkpoint, Chapter } from '../../shared/training';

// Each checkpoint is monotone. A late save from another device cannot roll progress back.
export function syncTraining(db: Database, player: number, updates: Checkpoint[]) {
  for (const { chapter, step, skipped, played } of updates) {
    db.run(
      `INSERT INTO training_progress(player,chapter,step,skipped,played) VALUES(?,?,?,?,?)
       ON CONFLICT(player,chapter) DO UPDATE SET
         step=max(step,excluded.step), skipped=max(skipped,excluded.skipped), played=max(played,excluded.played)
       WHERE step<excluded.step OR skipped<excluded.skipped OR played<excluded.played`,
      player,
      chapter,
      step,
      +skipped,
      +played,
    );
  }
  return db
    .many<{
      chapter: Chapter;
      step: number;
      skipped: number;
      played: number;
    }>('SELECT chapter,step,skipped,played FROM training_progress WHERE player=?', player)
    .map((row) => ({ ...row, skipped: !!row.skipped, played: !!row.played }));
}
