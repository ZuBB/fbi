import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const SPICY_SNACK_PREPARED_MESSAGE_TYPE = '🌶️';
const SPICY_SNACK_PREPARED_TOKEN = 'зварив Гостра закуска';

export const detectSpicySnackPreparedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === SPICY_SNACK_PREPARED_MESSAGE_TYPE &&
      message.includes(SPICY_SNACK_PREPARED_TOKEN)
    );
  },
  type: BotsMessageType.SPICY_SNACK_PREPARED,
};
