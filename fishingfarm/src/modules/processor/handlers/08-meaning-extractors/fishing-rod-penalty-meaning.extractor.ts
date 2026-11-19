import {
  ROD_COOLDOWN_PENALTY,
  toBadCatchVariant,
} from '../../../../shared/protocol/bad-catch.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';

// 'кулдаун рибалки x2', 'кулдаун x2', 'Кулдаун x2'
const COOLDOWN_MULTIPLIER_PATTERN =
  /(?:кулдаун|cooldown)[^x×\d]*[x×]\s*(\d+(?:[.,]\d+)?)/iu;

const toCooldownMultiplier = (message: string): number | null => {
  const raw = message.match(COOLDOWN_MULTIPLIER_PATTERN)?.[1];
  if (!raw) return null;

  const multiplier = Number(raw.replace(',', '.'));
  return Number.isFinite(multiplier) && multiplier > 0 ? multiplier : null;
};

export const extractFishingRodPenaltyMeaning = (
  message: string,
): StateMeaning => ({
  objectType: BotsMessageType.FISHING_ROD_PENALTY,
  state: {
    penalty: ROD_COOLDOWN_PENALTY,
    variant: toBadCatchVariant(message),
    cooldownMultiplier: toCooldownMultiplier(message),
  },
});
