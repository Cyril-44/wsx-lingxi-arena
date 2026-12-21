import { validProgress, type Checkpoint, type Chapter } from '../../shared/training';
import { pref, save } from './preferences';

export type TrainingAccount = { scope: string; sync: (rows: Checkpoint[]) => Promise<Checkpoint[]> };
export class CourseProgress {
  private key: string;
  private rows = new Map<Chapter, Checkpoint>();
  private pending = false;
  private syncing = false;
  status = '游客 · 进度保存在本机';
  constructor(
    private account: TrainingAccount | null,
    private update: (changed: boolean) => void,
  ) {
    this.key = 'training.' + (account?.scope ?? 'guest');
    try {
      const cached = JSON.parse(pref(this.key, '[]'));
      if (validProgress(cached)) for (const row of cached) this.merge(row);
    } catch {}
  }
  get(chapter: Chapter): Checkpoint {
    return this.rows.get(chapter) ?? { chapter, step: 0, skipped: false, played: false };
  }
  private merge(row: Checkpoint) {
    const old = this.get(row.chapter);
    const step = Math.max(old.step, row.step),
      skipped = old.skipped || row.skipped,
      played = old.played || row.played;
    if (step === old.step && skipped === old.skipped && played === old.played) return false;
    this.rows.set(row.chapter, { chapter: row.chapter, step, skipped, played });
    return true;
  }
  mark(chapter: Chapter, change: Partial<Omit<Checkpoint, 'chapter'>>) {
    if (!this.merge({ ...this.get(chapter), ...change })) return;
    save(this.key, JSON.stringify([...this.rows.values()]));
    void this.sync();
  }
  async sync() {
    if (!this.account) return;
    if (this.syncing) {
      this.pending = true;
      return;
    }
    this.syncing = true;
    this.status = '正在同步进度…';
    this.update(false);
    let changed = false;
    try {
      do {
        this.pending = false;
        const rows = await this.account.sync([...this.rows.values()]);
        if (!validProgress(rows)) throw Error();
        for (const row of rows) if (this.merge(row)) changed = true;
        save(this.key, JSON.stringify([...this.rows.values()]));
      } while (this.pending);
      this.status = '账号进度已同步';
    } catch {
      this.status = '进度暂存本机 · 重新打开教程时重试';
    } finally {
      this.syncing = false;
      this.update(changed);
    }
  }
}
