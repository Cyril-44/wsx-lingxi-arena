import type { Battle, Fighter } from '../../shared/battle';

export function giftStats(game: Battle, f: Fighter) {
  const carried = game.gifts!.counts[f.id];
  const delivered = f.delivered ?? 0;
  const dropped = game.giftDrops?.[f.id] ?? 0;
  return { picked: delivered + dropped + carried, delivered, dropped, carried };
}

export function giftSummary(game: Battle, f: Fighter) {
  const {picked, delivered, dropped, carried} = giftStats(game, f);
  return '送达 ' + f.objectives + ' 分　拾取 ' + picked + ' 枚　送回 ' + delivered + '　掉落 ' + dropped +
    (carried ? '　未送回 ' + carried : '');
}

export function giftCounts(game: Battle, f: Fighter) {
  const {picked, delivered, dropped} = giftStats(game, f);
  return [picked, delivered, dropped].join(' / ');
}
