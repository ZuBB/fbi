import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MESSAGE_TYPE = '⚔️';
const MESSAGE_PREFIX = 'атакує';
const MESSAGE_REGEX = / на \d+ шкоди! HP:/u;

export const detectSeaMonsterTookHitDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === MESSAGE_TYPE &&
      message.startsWith(MESSAGE_PREFIX) &&
      MESSAGE_REGEX.test(message)
    );
  },
  type: BotsMessageType.SEA_MONSTER_TOOK_HIT,
};
