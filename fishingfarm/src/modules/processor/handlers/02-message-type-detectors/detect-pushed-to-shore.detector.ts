import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const PUSHED_TO_SHORE_MARKERS = [
  'Прибило до берега',
  'Хвиля перевернула човен',
  'заснув на воді',
  'Човен прибило до берега',
] as const;

export const detectPushedToShoreDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return PUSHED_TO_SHORE_MARKERS.some((marker) => message.includes(marker));
  },
  type: BotsMessageType.PUSHED_TO_SHORE,
};
