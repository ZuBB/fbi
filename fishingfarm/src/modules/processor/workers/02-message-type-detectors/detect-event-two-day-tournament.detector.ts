import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const EVENT_TWO_DAY_TOURNAMENT_PREFIX = 'Рибальський турнір';

export const detectEventTwoDayTournamentDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.includes(EVENT_TWO_DAY_TOURNAMENT_PREFIX);
  },
  type: BotsMessageType.EVENT_TWO_DAY_TOURNAMENT,
};
