import type { FishKind } from '../../../../shared/protocol/fish.js';

const FIRST_LETTER = /\p{L}/u;

// Splits `🐟 Сом` or `🐟Сом` into its emoji and name; the name starts at the
// first letter, so emoji with variation selectors stay whole.
export const splitFishLabel = (label: string): FishKind | null => {
  const text = label.normalize('NFC').trim();
  const start = text.search(FIRST_LETTER);

  if (start < 0) {
    return null;
  }

  const emoji = text.slice(0, start).trim();
  const name = text.slice(start).trim();

  return { emoji: emoji || null, name };
};
