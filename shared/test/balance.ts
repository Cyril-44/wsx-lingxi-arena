// 固定种子自动对战。用同一套 AI 比较技能，不引入真人操作水平的差异。
import { Battle, CENTER } from '../battle.ts';
import { POWERS, CAST, LEVELS } from '../powers.ts';
import { arenas } from '../maps.ts';
const mode = process.argv[2] || 'solo';
const duel = mode === 'duel';
const team = ['bomb', 'tower'].includes(mode);
const runs = Number(process.argv[3] ?? (duel ? 9 : 80));
const level = Number(process.argv[4] ?? 1);
if (
  (!duel && !team && !['solo', 'free'].includes(mode)) ||
  !Number.isSafeInteger(runs) ||
  runs < 1 ||
  !Number.isInteger(level) ||
  !LEVELS[level]
) {
  console.error('用法  npm run balance -- solo|free|duel|bomb|tower [局数或轮数] [难度 0–3]');
  process.exit(1);
}
const results = POWERS.map((p) => ({ name: p.name, games: 0, wins: 0, dmg: 0, kills: 0 }));
let duration = 0,
  games = 0,
  draws = 0;
function seed(i: number) {
  let s = ((i + 10009) * 11471) >>> 0;
  Math.random = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function trial(i: number, role?: number, other?: number) {
  seed(i);
  const cast = mode === 'free' || duel ? null : CAST;
  const p = role ?? (cast ? cast[i % cast.length].p : i % 18);
  // 乱斗用联机结算规则，确保第一席出局后模拟继续。团队战使用单机的补位规则。
  const b = new Battle(p, level, () => {}, cast, {
    online: !team,
    map: i % arenas.length,
    mode: mode === 'tower' || mode === 'bomb' ? mode : 'solo',
    size: i % 2 ? 3 : 5,
    seats: duel ? [null, { p: other! }] : [],
  });
  if (duel) {
    b.fighters.length = 2;
    b.blocks = [];
    b.items = [];
    for (const f of b.fighters) {
      f.x = CENTER.x + (f.id ? 1 : -1) * (65 + (i % 3) * 80);
      f.y = CENTER.y;
    }
  }
  for (const f of b.fighters) f.human = false;
  const seconds = duel ? 30 : mode === 'bomb' ? 1800 : mode === 'tower' ? 900 : 420;
  for (let tick = 0; tick < seconds * 30 && !b.rank; tick++) b.step(1 / 30);
  if (!b.rank) draws++;
  for (const f of b.fighters) {
    const row = results[f.p];
    row.games++;
    row.wins += b.rank ? Number(b.winner === f.team) : 1 / (team ? 2 : b.fighters.length);
    row.kills += f.kills;
    row.dmg += f.total;
  }
  duration += b.time;
  games++;
}
if (duel) {
  const n = POWERS.length;
  // 双方轮流出生在左右两侧，每三轮覆盖近、中、远三种初始距离。
  for (let i = 0; i < runs; i++)
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) trial(i * (n * n + 1) + a * n + b, a, b);
} else for (let i = 0; i < runs; i++) trial(i);
console.log(
  mode,
  LEVELS[level].name,
  games,
  '局，超时',
  draws,
  '局，平均时长',
  (duration / games).toFixed(1),
  '秒',
);
console.log('能力\t出场\t胜率(%)\t场均伤害\t场均击败');
for (const r of results.filter((r) => r.games).sort((a, b) => b.wins / b.games - a.wins / a.games)) {
  console.log(
    [
      r.name,
      r.games,
      ((r.wins * 100) / r.games).toFixed(1),
      Math.round(r.dmg / r.games),
      (r.kills / r.games).toFixed(2),
    ].join('\t'),
  );
}
