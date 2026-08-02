import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MESSAGE =
  'невідома команда. Доступно: створити, інфо, запросити, прийняти, вигнати, покинути, офіцер, вклад, розпустити';

export const detectGuildUnknownCommandDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.includes(MESSAGE);
  },
  type: BotsMessageType.GUILD_UNKNOWN_COMMAND,
};
