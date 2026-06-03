import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const NON_ACTIONABLE_WHILE_IN_MINE_MESSAGE = 'ти зараз в шахті! Зачекай поки повернешся ⛏️';

export const detectNonActionableWhileInMineDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message === NON_ACTIONABLE_WHILE_IN_MINE_MESSAGE;
  },
  type: BotsMessageType.NON_ACTIONABLE_WHILE_IN_MINE,
};
