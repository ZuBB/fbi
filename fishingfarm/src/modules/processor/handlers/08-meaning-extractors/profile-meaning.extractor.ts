import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import { PLAYER_PROFILE_STATE } from '../../../../shared/protocol/current-buffs.js';

// '★23 ✦1 Lv.10 Бог рибалки …' is prestige 23 and extended prestige 1. Each
// mark is missing below its first level: 'Lv.9 Легенда …' has neither.
const PROFILE_PATTERN =
  /^(?:★(?<prestige>\d+)\s*)?(?:✦(?<extended>\d+)\s*)?Lv\.(?<level>\d+)\s+/u;

export const extractProfileMeaning = (message: string): StateMeaning | null => {
  const groups = message.match(PROFILE_PATTERN)?.groups;

  if (!groups) return null;

  return {
    objectType: PLAYER_PROFILE_STATE,
    state: {
      prestigeLevel: Number(groups.prestige ?? 0),
      extendedPrestigeLevel: Number(groups.extended ?? 0),
      level: Number(groups.level),
    },
  };
};
