import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const PREFIX = 'Нова подія: ';
const SUFFIX = '| !подія';
const REMAINING = ') | Залишилось:';
// const EVENT_TWO_DAY_TOURNAMENT_PREFIX = '🏆 Рибальський турнір';

export const detectEventTwoDayTournamentDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return (
      message.includes(PREFIX) ||
      message.includes(REMAINING) ||
      message.endsWith(SUFFIX)
    );
  },
  type: BotsMessageType.TWO_DAY_EVENT,
};
