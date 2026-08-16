import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const GATHERING_MARKERS = new Set(['🌿', '💎🌿']);
const GATHERING_RETURNED_TOKENS = [
  'повернувся з галявини!',
  'повернувся з галявини достроково!',
];

export const detectGatheringReturnedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    !!messageType &&
    GATHERING_MARKERS.has(messageType) &&
    GATHERING_RETURNED_TOKENS.some((token): boolean =>
      message.startsWith(token),
    ),
  type: BotsMessageType.GATHERING_RETURNED,
};
