import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const DAILY_TOURNAMENT_STATUS_MESSAGE_TYPE_PREFIX = '🏆 Турнір дня';

export const detectDailyTournamentStatusDetector: MessageTypeDetector = {
  check: (_message: string, messageType: string | null) => {
    return !!messageType?.startsWith(DAILY_TOURNAMENT_STATUS_MESSAGE_TYPE_PREFIX);
  },
  type: BotsMessageType.DAILY_TOURNAMENT_STATUS,
};
