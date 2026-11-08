import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';
import { isSeaMonsterMarker } from './_sea-monsters.js';

// '🐙 Гігантський Восьминіг ПЕРЕМОЖЕНИЙ! 🎉 Учасники (2) отримали по 800💰! Топ: @gazdazubb: 2477шк | @thirdfile: 523шк'
const DEFEATED_TOKEN = ' ПЕРЕМОЖЕНИЙ! ';

export const detectSeaMonsterDefeatedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    isSeaMonsterMarker(messageType) && message.includes(DEFEATED_TOKEN),
  type: BotsMessageType.SEA_MONSTER_DEFEATED,
};
