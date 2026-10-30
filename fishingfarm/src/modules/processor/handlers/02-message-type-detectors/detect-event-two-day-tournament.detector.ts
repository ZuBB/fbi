import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import { TWO_DAY_EVENT_NAMES } from '../../../../shared/protocol/current-buffs.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const NEW_EVENT_PREFIX = 'Нова подія:';
const REMAINING_TIME_MARKER = '| Залишилось:';

// Only the name identifies an event: the game changes event emojis, e.g.
// '🎃 Фестиваль врожаю' and '☀️ Спокійний день'.
export const detectEventTwoDayTournamentDetector: MessageTypeDetector = {
  check: (message: string) =>
    TWO_DAY_EVENT_NAMES.some(
      (name) =>
        message.startsWith(`${NEW_EVENT_PREFIX} ${name}!`) ||
        (message.startsWith(`${name}:`) &&
          message.includes(REMAINING_TIME_MARKER)),
    ),
  type: BotsMessageType.TWO_DAY_EVENT,
};
