import { routes } from '../../shared/routes';
import { validCard, type Card } from '../../shared/cards';

type Entry = Card & { tag: string };
type Catalog = { version: string; cards: Entry[] };
async function store(key: string, write?: Catalog): Promise<Catalog | undefined> {
  return new Promise<Catalog | undefined>((resolve) => {
    const open = indexedDB.open('lingxi-portraits', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('catalog');
    open.onerror = open.onblocked = () => resolve(undefined);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('catalog', write ? 'readwrite' : 'readonly');
        const table = tx.objectStore('catalog');
        const op = write ? table.put(write, key) : table.get(key);
        tx.oncomplete = () => resolve(write ? undefined : op.result);
        tx.onabort = () => resolve(undefined);
      } catch {
        resolve(undefined);
      } finally {
        db.close();
      }
    };
  }).catch(() => undefined);
}
const digest = async (text: string) => {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(raw, 0, 12), (v) => v.toString(16).padStart(2, '0')).join('');
};
async function validImage(card: Entry) {
  return (
    validCard(card) &&
    (card.image ? !!card.tag && (!crypto.subtle || (await digest(card.image)) === card.tag) : card.tag === '')
  );
}
let loaded = false,
  cache: Catalog | undefined;
export async function refreshCards(profile: string, apply: (cards: Card[]) => Promise<void>) {
  if (!loaded) {
    loaded = true;
    try {
      const saved = await store(profile);
      if (saved && Array.isArray(saved.cards) && saved.cards.length <= 25 && crypto.subtle) {
        const meta = [];
        for (const c of saved.cards) {
          if (!(await validImage(c))) throw Error();
          meta.push({ p: c.p, alias: c.alias, ability: c.ability, revision: c.revision, tag: c.tag });
        }
        if ((await digest(JSON.stringify(meta))) === saved.version) {
          await apply(saved.cards);
          cache = saved;
        }
      }
    } catch {
      /* An unavailable or damaged cache is a cold start. */
    }
  }
  const get = (query: string) =>
    fetch(new URL(routes.cards + '?' + query, profile), {
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
  const response = await get('manifest=1&version=' + (cache?.version ?? ''));
  if (!response.ok || response.status === 204) return;
  const { version, cards }: Catalog = await response.json();
  if (!/^[a-f0-9]{24}$/.test(version) || !Array.isArray(cards) || cards.length > 25) return;
  const missing: number[] = [];
  for (const c of cards) {
    c.image = '';
    if (!validCard(c) || typeof c.tag !== 'string') return;
    if (!c.tag) continue;
    const hit = cache?.cards.find((old) => old.tag === c.tag);
    if (hit) c.image = hit.image;
    else missing.push(c.p);
  }
  if (missing.length) {
    const images = await get('ids=' + missing.join(','));
    if (!images.ok) return;
    const rows: Card[] = (await images.json()).cards;
    for (const c of cards)
      if (missing.includes(c.p)) {
        const row = rows.find((r) => r.p === c.p && r.revision === c.revision);
        if (!row) return;
        c.image = row.image;
      }
  }
  for (const c of cards) if (!(await validImage(c))) return;
  await apply(cards);
  cache = { cards, version };
  await store(profile, cache);
}
