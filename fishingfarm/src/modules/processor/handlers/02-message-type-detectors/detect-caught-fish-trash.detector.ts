import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const TRASH_CATCH_MARKERS = ['витягнув', '😅', '⏳', 'хутро'];

export const detectCaughtTrashDetector: MessageTypeDetector = {
  check: (message) =>
    TRASH_CATCH_MARKERS.every((marker) => message.includes(marker)),
  type: BotsMessageType.CAUGHT_TRASH,
};
