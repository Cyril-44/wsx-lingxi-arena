import { validDirect, type DirectScore } from '../../../shared/direct-score';
import { pref, save } from '../preferences';

// Each entry has its own key so concurrent tabs cannot overwrite each other's queue.
export function uploads(scope: string, send: (score: DirectScore)=>Promise<boolean>) {
  const prefix = 'rtc.pending.' + scope + '.';
  const pending = new Map<string,DirectScore>();
  let busy = false, stopped = false, retry = 0;
  try {
    for (let i=0;i<localStorage.length;i++) {
      const key = localStorage.key(i)?.slice(3);
      if (!key?.startsWith(prefix)) continue;
      try {
        const row = JSON.parse(pref(key,'null'));
        if (validDirect(row)) pending.set(key,row);
      } catch {}
    }
  } catch {}
  async function flush() {
    if (busy || stopped) return;
    busy = true;
    try {
      for (const [key,row] of pending) {
        if (stopped) break;
        try {
          if (!await send(row)) break;
        } catch { break; }
        pending.delete(key);
        try { localStorage.removeItem('lx.'+key); } catch {}
      }
    } finally {
      busy = false;
      if (!stopped && pending.size) retry = window.setTimeout(flush,60000);
    }
  }
  void flush();
  return {
    add(row: DirectScore) {
      if (!validDirect(row) || stopped) return;
      const key = prefix + row.uuid;
      pending.set(key,row);
      save(key,JSON.stringify(row));
      clearTimeout(retry);
      void flush();
    },
    stop() { stopped=true; clearTimeout(retry); },
  };
}
