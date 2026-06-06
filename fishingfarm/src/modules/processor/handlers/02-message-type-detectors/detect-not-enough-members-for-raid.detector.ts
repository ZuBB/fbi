import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// EXAMPLE: "потрібно мінімум 3 учасники для рейду (зараз 1)."

const INCLUDES1 = 'потрібно мінімум';
const INCLUDES2 = 'для рейду (зараз';

export const detectNotEnoughMembersForRaidDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return (
      message.includes(INCLUDES1) &&
      message.includes(INCLUDES2)
    );
  },
  type: BotsMessageType.NOT_ENOUGH_MEMBERS_FOR_RAID,
};
