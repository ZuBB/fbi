import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const NEW_EVENT_PREFIX = 'Нова подія:';
const REMAINING_TIME_MARKER = '| Залишилось:';

const EVENT_PAIRS = [
  ['🌊', 'Шторм'],
  ['🌕', 'Повний місяць'],
  ['🌾', 'Фестиваль врожаю'],
  ['💰', 'Золота лихоманка'],
  ['🎣', 'Рибальський турнір'],
  ['🌅', 'Штиль'],
  ['🌊', 'Штиль'],
  ['🌿', 'День травника'],
] as const;

export const detectEventTwoDayTournamentDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return EVENT_PAIRS.some(
      ([emoji, name]) =>
        (message.startsWith(`${NEW_EVENT_PREFIX} ${name}!`) ||
          (message.startsWith(`${name}:`) &&
            message.includes(REMAINING_TIME_MARKER))) &&
        (message.includes(emoji) || messageType?.includes(emoji)),
    );
  },
  type: BotsMessageType.TWO_DAY_EVENT,
};
