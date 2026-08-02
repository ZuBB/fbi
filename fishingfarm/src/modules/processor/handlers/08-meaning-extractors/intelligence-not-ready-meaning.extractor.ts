import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../../../shared/constants/time.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';

const DURATION_PATTERN =
  /зачекай\s*(?:(\d+)хв)?\s*(?:(\d+)с)?\s*перед наступною розвідкою/iu;

export const extractIntelligenceNotReadyMeaning = (
  message: string,
  observedAt: string,
): StateMeaning | null => {
  const match = message.match(DURATION_PATTERN);
  if (!match) return null;
  const remainingSeconds =
    Number(match[1] ?? 0) * SECONDS_PER_MINUTE + Number(match[2] ?? 0);
  const observedAtMs = Date.parse(observedAt);
  if (remainingSeconds <= 0 || !Number.isFinite(observedAtMs)) return null;

  return {
    objectType: BotsMessageType.INTELLIGENCE_NOT_READY,
    state: {
      remainingSeconds,
      nextAllowedAt: new Date(
        observedAtMs + remainingSeconds * MILLISECONDS_PER_SECOND,
      ).toISOString(),
    },
  };
};
