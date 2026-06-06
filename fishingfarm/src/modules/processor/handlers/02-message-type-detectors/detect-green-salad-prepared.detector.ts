import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const GREEN_SALAD_PREPARED_MESSAGE_TYPE = '🥗';
const GREEN_SALAD_PREPARED_TOKEN = 'зварив Овочевий салат';

export const detectGreenSaladPreparedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === GREEN_SALAD_PREPARED_MESSAGE_TYPE &&
      message.includes(GREEN_SALAD_PREPARED_TOKEN)
    );
  },
  type: BotsMessageType.GREEN_SALAD_PREPARED,
};
