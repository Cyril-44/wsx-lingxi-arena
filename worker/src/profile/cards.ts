import type { D1Database } from '@cloudflare/workers-types';
import { validCard, type Card } from '../../../shared/cards';
import { digest, fail, json, type Player } from './auth';
import { many, query } from './sql';

const tag = async (s: string) => (s ? (await digest(s)).slice(0, 24) : '');
export async function publish(db: D1Database, player: Player, card?: Card) {
  if (!validCard(card)) return fail('请检查头像和称呼');
  const { p, alias, ability, image, revision } = card;
  const saved = await query(
    db,
    `INSERT INTO character_cards(p,alias,ability,image,tag,revision)
    SELECT ?,?,?,?,?, (SELECT COALESCE(MAX(revision),0)+1 FROM character_cards)
    WHERE COALESCE((SELECT revision FROM character_cards WHERE p=?),0)=?
      AND EXISTS(SELECT 1 FROM players WHERE id=? AND verifier=? AND disabled=0)
    ON CONFLICT(p) DO UPDATE SET alias=excluded.alias,ability=excluded.ability,
      image=excluded.image,tag=excluded.tag,revision=excluded.revision
    RETURNING revision`,
    p,
    alias,
    ability,
    image,
    await tag(image),
    p,
    revision,
    player.id,
    player.verifier,
  ).first();
  return saved ? json(saved) : fail('资料已更新，请重新打开角色编辑器', 409);
}

export async function cards(db: D1Database, params: URLSearchParams) {
  if (params.get('manifest') === '1') {
    const rows = await many<Omit<Card, 'image'> & { tag: string | null; image: string }>(
      db,
      'SELECT p,alias,ability,revision,tag,CASE WHEN tag IS NULL THEN image END image FROM character_cards ORDER BY p',
    );
    const cards = [];
    const fill = [];
    for (const row of rows) {
      const { p, alias, ability, revision } = row;
      const hash = row.tag ?? (await tag(row.image));
      if (row.tag === null)
        fill.push(
          query(
            db,
            'UPDATE character_cards SET tag=? WHERE p=? AND revision=? AND tag IS NULL',
            hash,
            p,
            revision,
          ),
        );
      cards.push({ p, alias, ability, revision, tag: hash });
    }
    if (fill.length) await db.batch(fill);
    const version = await tag(JSON.stringify(cards));
    return params.get('version') === version ? new Response(null, { status: 204 }) : json({ cards, version });
  }
  const ids = params.get('ids');
  if (!ids || !/^\d{1,2}(,\d{1,2}){0,24}$/.test(ids)) return fail('请指定角色或目录');
  const slots = ids.split(',').map(Number);
  return json({
    cards: await many(
      db,
      `SELECT p,image,revision FROM character_cards WHERE p IN (${slots.map(() => '?')})`,
      ...slots,
    ),
  });
}
