import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const LEVEL_TOKEN = 'Lv.';
const XP_TOKEN = 'xp) |';
// The rod's details follow the level with the rod and its catch bonus:
// 'Lv.9 Легенда (39052/50000xp) | Вудка Посейдона | +30% улов | …'. A profile
// never lists a catch bonus there.
const ROD_DETAILS_PATTERN = /xp\) \| [^|]+ \| \+\d+% улов/u;

export const detectProfileResponseDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    const condition1 = message.includes(LEVEL_TOKEN);
    const condition2 = message.includes(XP_TOKEN);

    return condition1 && condition2;
  },
  type: (message: string): BotsMessageType =>
    ROD_DETAILS_PATTERN.test(message)
      ? BotsMessageType.ROD_DETAILS
      : BotsMessageType.PROFILE,
};
