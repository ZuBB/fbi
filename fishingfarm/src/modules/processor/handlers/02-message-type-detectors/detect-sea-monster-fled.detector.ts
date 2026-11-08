import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';
import { isSeaMonsterMarker } from './_sea-monsters.js';

// '🐙 Гігантський Восьминіг ВТІК! 0% шкоди 💀'
// '🐉 Морський Змій ВТІК! 33% шкоди | Нагорода 1 бійцям (5+ ударів) | Штраф 1 ледарям (-1666💰) 💀'
const FLED_TOKEN = ' ВТІК! ';

export const detectSeaMonsterFledDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    isSeaMonsterMarker(messageType) && message.includes(FLED_TOKEN),
  type: BotsMessageType.SEA_MONSTER_FLED,
};
