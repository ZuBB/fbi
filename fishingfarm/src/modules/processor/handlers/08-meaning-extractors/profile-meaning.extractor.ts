import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import { PLAYER_PROFILE_STATE } from '../../../../shared/protocol/current-buffs.js';

export const extractProfileMeaning = (message: string): StateMeaning | null => {
  const match = message.match(/^(★*)Lv\.(\d+)\s+/u);
  if (!match) return null;
  return {
    objectType: PLAYER_PROFILE_STATE,
    state: {
      prestigeLevel: Array.from(match[1]).length,
      level: Number(match[2]),
    },
  };
};
