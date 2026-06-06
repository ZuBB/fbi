import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MESSAGE_TYPE = '⚔️';
const INCLUDES1 = 'Учасники';
const INCLUDES2 = 'Рейди сьогодні:';

/*
  EXAMPLE:

  "⚔️ СоскиХомки | Рівень 3 | XP: 23143/35000 | Банк: 14216195 | Учасники (9/10): neohomka, iijiactujiih, dev1lsdance, bitnep92, partizan_ukr, erx345, twinkie_toes, skyagent, dumpavlo | Бонуси: +5% хутро, +10% XP | Рейди сьогодні: 1/2",

*/
export const detectGuildDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType?.startsWith(MESSAGE_TYPE) === true &&
      message.includes(INCLUDES1) &&
      message.includes(INCLUDES2)
    );
  },
  type: BotsMessageType.GUILD,
};
