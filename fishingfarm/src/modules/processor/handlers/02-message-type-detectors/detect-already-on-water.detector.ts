import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const ALREADY_ON_WATER_MESSAGE = 'ти вже на воді!';

export const detectAlreadyOnWaterDetector: MessageTypeDetector = {
  check: (message: string) => message.startsWith(ALREADY_ON_WATER_MESSAGE),
  type: BotsMessageType.ALREADY_ON_WATER,
};
