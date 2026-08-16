import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import { BOAT_STATE } from '../../../../shared/protocol/current-buffs.js';
import { parseBuffEffects } from './buff-effects.parser.js';

export const extractBoatMeaning = (
  message: string,
  observedAt: string,
): StateMeaning | null => {
  const level = Number(message.match(/рів\.(\d+)/u)?.[1]);
  const capacity = Number(message.match(/Ємність:\s*(\d+)/u)?.[1]);

  if (!Number.isInteger(level) || !Number.isInteger(capacity)) return null;

  const effects = parseBuffEffects(message.split('| Далі:')[0], 'boat', null);

  return {
    objectType: BOAT_STATE,
    state: { level, capacity, observedAt, effects },
  };
};
