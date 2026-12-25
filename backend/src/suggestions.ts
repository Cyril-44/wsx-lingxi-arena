import { suggestionCategories, type InboxItem, type Suggestion } from '../../shared/accounts';
import { arenas, supportsMap } from '../../shared/maps';
import { isMode, modeNames } from '../../shared/modes';
import type { Database } from './database';

export function validSuggestion(s: Suggestion | undefined): s is Suggestion {
  return !!s && suggestionCategories.some((category) => category === s.category) &&
    typeof s.title === 'string' && s.title.trim().length >= 2 && s.title.trim().length <= 60 &&
    typeof s.content === 'string' && s.content.trim().length >= 5 && s.content.trim().length <= 1200 &&
    (s.mode === 'lobby' ? s.arena === -1 : isMode(s.mode) && supportsMap(s.mode, s.arena));
}

export function readSuggestions(db: Database, limit: number, before = Number.MAX_SAFE_INTEGER) {
  return db.many<InboxItem>(
    `SELECT s.id,s.player,p.name,s.category,s.title,s.content,s.mode,s.arena,s.created,s.status
     FROM suggestions s JOIN players p ON p.id=s.player
     WHERE s.id < ? ORDER BY s.id DESC LIMIT ?`,
    before, limit,
  );
}

export function suggestionPage(db: Database, before?: number) {
  const size = 30;
  const rows = readSuggestions(db, size + 1, before);
  const suggestions = rows.slice(0, size).map(({ mode, arena, ...item }) => ({
    ...item,
    context: mode === 'lobby' ? '主页面' : modeNames[mode] + ' · ' + (arenas[arena]?.name ?? '未知地图'),
  }));
  return { suggestions, more: rows.length > size };
}
