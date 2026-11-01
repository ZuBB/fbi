import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import type { AquariumMeaningState } from '../../../../shared/protocol/fish.js';
import { readAquariumList } from './aquarium-part-meaning.extractor.js';

// EXAMPLES:
// "🐟стандарт 41/45 | ✦ЕП 24/24 | 🏮ліхтарі 5/5" (the kinds follow in parts)
// "🐟стандарт 29/45 | бракує: !акваріум бракує — 🐟стандарт: 🐟Бичок, 🐟Плітка, …"

const INLINE_LIST_PATTERN = / — (.+)$/su;

// Only a summary that lists the kinds itself has a meaning.
export const extractAquariumMeaning = (
  message: string,
): StateMeaning | null => {
  const list = message.match(INLINE_LIST_PATTERN)?.[1];
  const fish = list ? readAquariumList(list) : [];

  if (fish.length === 0) {
    return null;
  }

  const state: AquariumMeaningState = { fish };

  return { objectType: BotsMessageType.AQUARIUM, state };
};
