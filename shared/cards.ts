import { CAST } from './powers.ts';

// Public, cosmetic fields only. The revision is also the compare-and-swap token for this card.
export type Card = { p: number; alias: string; ability: string; image: string; revision: number };
export const cardLimit = 220000;
export function validCard(value: unknown): value is Card {
  if (!value || typeof value !== 'object') return false;
  const { p, alias, ability, image, revision } = value as Card;
  const label = (s: string, max: number) =>
    typeof s === 'string' && s.length <= max && s === s.trim() && !/[<>&\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(s);
  return CAST.some(c => c.p === p) && Number.isSafeInteger(revision) && revision >= 0 &&
    label(alias, 6) && label(ability, 8) && !!ability &&
    typeof image === 'string' && image.length <= cardLimit &&
    (!image || /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(image) && image.length % 4 === 3);
}
