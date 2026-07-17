import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  TWO_DAY_EVENT_NAMES,
  TWO_DAY_EVENT_STATE,
} from '../../../../shared/protocol/current-buffs.js';

export const extractTwoDayEventMeaning = (
  message: string,
  observedAt: string,
): StateMeaning | null => {
  if (!message.startsWith('Нова подія:')) return null;
  const name = TWO_DAY_EVENT_NAMES.find((candidate) => message.includes(candidate));
  if (!name) return null;
  const remaining = message.match(/Залишилось:\s*(?:(\d+)г)?\s*(?:(\d+)хв)?/u);
  if (!remaining) return null;
  const minutes = Number(remaining[1] ?? 0) * 60 + Number(remaining[2] ?? 0);
  if (minutes <= 0) return null;
  return {
    objectType: TWO_DAY_EVENT_STATE,
    state: {
      name,
      observedAt,
      validTill: new Date(Date.parse(observedAt) + minutes * 60_000).toISOString(),
    },
  };
};
