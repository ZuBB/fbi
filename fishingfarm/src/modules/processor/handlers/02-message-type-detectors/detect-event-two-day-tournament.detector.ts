import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// const REMAINING = 'залишилось';
// const PREFIX = 'нова подія';
// 'Турнір з рибалки',
const EVENT_MARKERS = ['🌊', '🌕', '🌾', '💰', '🎣', '🌅', '🌿', '🏆'];
const EVENT_NAMES = [
  'Шторм',
  'Повний місяць',
  'Фестиваль врожаю',
  'Золота лихоманка',
  'Рибальський турнір',
  'Штиль',
  'День травника',
];

export const detectEventTwoDayTournamentDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return (
      EVENT_MARKERS.some((marker) => message.includes(marker)) ||
      EVENT_NAMES.some((name) => message.includes(name))
    );
  },
  type: BotsMessageType.TWO_DAY_EVENT,
};
