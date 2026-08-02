import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';

const MUTE_DURATION_PATTERN = /мут\s+(\d+(?:[.,]\d+)?)\s*хв/iu;

export const extractFishingSadnessMeaning = (
  message: string,
): StateMeaning | null => {
  const match = message.match(MUTE_DURATION_PATTERN);
  if (!match) return null;

  const durationMinutes = Number(match[1]?.replace(',', '.'));
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) return null;

  return {
    objectType: BotsMessageType.FISHING_SADNESS,
    state: { durationMinutes },
  };
};
