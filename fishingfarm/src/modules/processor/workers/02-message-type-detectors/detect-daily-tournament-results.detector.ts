import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const DAILY_TOURNAMENT_RESULTS_MESSAGE_TYPE_PREFIX = '🏆 Підсумки дня';

export const detectDailyTournamentResultsDetector: MessageTypeDetector = {
  check: (_message: string, messageType: string | null) => {
    return !!messageType?.startsWith(DAILY_TOURNAMENT_RESULTS_MESSAGE_TYPE_PREFIX);
  },
  type: BotsMessageType.DAILY_TOURNAMENT_RESULTS,
};
