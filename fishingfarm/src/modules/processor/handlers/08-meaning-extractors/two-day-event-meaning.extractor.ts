import {
  MILLISECONDS_PER_MINUTE,
  SECONDS_PER_MINUTE,
} from '../../../../shared/constants/time.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  TWO_DAY_EVENT_NAMES,
  TWO_DAY_EVENT_STATE,
} from '../../../../shared/protocol/current-buffs.js';

const NEW_EVENT_PREFIX = 'Нова подія:';

export const extractTwoDayEventMeaning = (
  message: string,
  observedAt: string,
): StateMeaning | null => {
  const name = TWO_DAY_EVENT_NAMES.find(
    (candidate) =>
      message.startsWith(`${NEW_EVENT_PREFIX} ${candidate}!`) ||
      message.startsWith(`${candidate}:`),
  );
  if (!name) return null;
  const remaining = message.match(/Залишилось:\s*(?:(\d+)г)?\s*(?:(\d+)хв)?/u);
  if (!remaining) return null;
  const minutes =
    Number(remaining[1] ?? 0) * SECONDS_PER_MINUTE + Number(remaining[2] ?? 0);
  if (minutes <= 0) return null;
  const cooldown = message.match(/Кулдаун рибалки -(\d+)%/u);
  return {
    objectType: TWO_DAY_EVENT_STATE,
    state: {
      name,
      observedAt,
      validTill: new Date(
        Date.parse(observedAt) + minutes * MILLISECONDS_PER_MINUTE,
      ).toISOString(),
      ...(cooldown ? { cooldownPercent: Number(cooldown[1]) } : {}),
    },
  };
};
