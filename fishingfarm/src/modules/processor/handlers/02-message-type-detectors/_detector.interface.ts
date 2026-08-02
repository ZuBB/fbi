import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';

export interface MessageTypeDetector {
  check: (message: string, messageType: string | null) => boolean;
  type:
    | BotsMessageType
    | ((message: string, messageType: string | null) => BotsMessageType);
}
