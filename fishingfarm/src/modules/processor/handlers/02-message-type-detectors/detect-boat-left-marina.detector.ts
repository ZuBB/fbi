import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const BOAT_LEFT_MARINA_PREFIX = 'виплив';

export const detectBoatLeftMarinaDetector: MessageTypeDetector = {
  check: (message: string) => message.startsWith(BOAT_LEFT_MARINA_PREFIX),
  type: BotsMessageType.BOAT_LEFT_MARINA,
};
