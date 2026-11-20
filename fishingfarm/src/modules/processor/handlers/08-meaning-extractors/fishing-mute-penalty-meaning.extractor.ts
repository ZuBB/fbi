import {
  MUTE_PENALTY,
  toBadCatchVariant,
  UNKNOWN_PENALTY,
} from '../../../../shared/protocol/bad-catch.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';

const MUTE_DURATION_PATTERN = /мут\s+(\d+(?:[.,]\d+)?)\s*хв/iu;

const toDurationMinutes = (message: string): number | null => {
  const match = message.match(MUTE_DURATION_PATTERN);
  if (!match) return null;

  const durationMinutes = Number(match[1]?.replace(',', '.'));
  return Number.isFinite(durationMinutes) && durationMinutes > 0
    ? durationMinutes
    : null;
};

// A bad catch without a readable mute stays 'unknown', so it is still recorded.
export const extractFishingMutePenaltyMeaning = (
  message: string,
): StateMeaning => {
  const variant = toBadCatchVariant(message);
  const durationMinutes = toDurationMinutes(message);

  return {
    objectType: BotsMessageType.FISHING_MUTE_PENALTY,
    state:
      durationMinutes === null
        ? { penalty: UNKNOWN_PENALTY, variant }
        : { penalty: MUTE_PENALTY, variant, durationMinutes },
  };
};
