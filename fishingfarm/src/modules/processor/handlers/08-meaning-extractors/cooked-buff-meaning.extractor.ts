import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import { SOURCE_BUFFS_STATE_PREFIX } from '../../../../shared/protocol/current-buffs.js';
import { recipeId } from '../../../../shared/protocol/recipes.js';
import { parseBuffEffects } from './buff-effects.parser.js';

export const extractCookedBuffMeaning = (
  message: string,
  observedAt: string,
): StateMeaning | null => {
  const name = message.match(/зварив\s+(.+?)!/u)?.[1];
  const hours = Number(message.match(/на\s+(\d+)г/iu)?.[1] ?? 0);
  if (!name || hours <= 0) return null;
  const id = recipeId(name);
  if (!id) return null;
  const source = `consumable:${id}`;
  const validTill = new Date(Date.parse(observedAt) + hours * 60 * 60 * 1000).toISOString();
  const effects = parseBuffEffects(message, source, validTill);
  return effects.length ? {
    objectType: `${SOURCE_BUFFS_STATE_PREFIX}${source}:${observedAt}`,
    state: { mode: 'temporary', source, observedAt, validTill, effects },
  } : null;
};
