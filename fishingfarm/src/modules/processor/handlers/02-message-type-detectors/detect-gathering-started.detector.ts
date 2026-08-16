import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const GATHERING_MARKERS = new Set(['🌿', '💎🌿']);
const GATHERING_STARTED_REGEX = /^пішов на галявину на(?: \S+)? хв/u;

export const detectGatheringStartedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    !!messageType &&
    GATHERING_MARKERS.has(messageType) &&
    GATHERING_STARTED_REGEX.test(message),
  type: BotsMessageType.GATHERING_STARTED,
};
