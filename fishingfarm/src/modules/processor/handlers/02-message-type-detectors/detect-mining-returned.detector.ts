import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MINING_MARKERS = new Set(['⛏️', '💎⛏️']);
const MINING_RETURNED_TOKENS = [
  'повернувся з шахти!',
  'повернувся з шахти достроково!',
];

export const detectMiningReturnedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      !!messageType &&
      MINING_MARKERS.has(messageType) &&
      MINING_RETURNED_TOKENS.some((token): boolean => message.startsWith(token))
    );
  },
  type: BotsMessageType.MINING_RETURNED,
};
