import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import type { AchievementsListMeaningState } from '../../../../shared/protocol/fish.js';

// EXAMPLE: "🎣Титан(15k🐟) 💎Корона(5k💎) ⛵Пірат(500⛵) … 💰Мідас(50M💰)"

const FISH_TIER_PATTERN = /🎣[^()]*\(([\d.]+)([kM]?)🐟\)/u;
const THOUSAND = 1_000;
const MILLION = 1_000_000;
const MULTIPLIERS: Record<string, number> = { '': 1, k: THOUSAND, M: MILLION };

// A player below the first fishing tier has no 🎣 entry at all.
export const extractAchievementsListMeaning = (
  message: string,
): StateMeaning => {
  const match = message.match(FISH_TIER_PATTERN);
  const total = match
    ? Math.round(Number(match[1]) * (MULTIPLIERS[match[2] ?? ''] ?? 1))
    : null;
  const state: AchievementsListMeaningState = {
    fishTier: match ? match[0] : null,
    fishTotal: total !== null && Number.isFinite(total) ? total : null,
  };

  return { objectType: BotsMessageType.ACHIEVEMENTS_LIST, state };
};
