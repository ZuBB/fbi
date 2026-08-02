import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const NEW_EVENT_PREFIX = 'Нова подія:';

const EVENT_PAIRS = [
  ['🌊', 'Шторм'],
  ['🌕', 'Повний місяць'],
  ['🌾', 'Фестиваль врожаю'],
  ['💰', 'Золота лихоманка'],
  ['🎣', 'Рибальський турнір'],
  ['🌅', 'Штиль'],
  ['🌿', 'День травника'],
] as const;

export const detectEventTwoDayTournamentDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    if (!message.startsWith(NEW_EVENT_PREFIX)) return false;
    return EVENT_PAIRS.some(
      ([emoji, name]) =>
        message.includes(name) &&
        (message.includes(emoji) || messageType?.includes(emoji)),
    );
  },
  type: BotsMessageType.TWO_DAY_EVENT,
};
