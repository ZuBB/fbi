import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const END_FISHING_PATTERN = /^здав \d+ риб\s+→\s+\+\d+💰$/u;

// response-to-return-command
export const detectEndOfFishingDetector: MessageTypeDetector = {
  check: (message: string) => END_FISHING_PATTERN.test(message),
  type: BotsMessageType.END_FISHING,
};
