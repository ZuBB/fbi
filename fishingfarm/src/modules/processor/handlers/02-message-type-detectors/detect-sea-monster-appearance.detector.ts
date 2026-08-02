import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const ATTACK_TOKEN = 'АТАКУЄ!';
const HP_TOKEN = 'HP:';
const ATTACK_COMMAND_TOKEN = 'Пишіть !атака';

const FIERCE_ANIMAL_ATTACKS = [
  '🐉', // 'Морський Змій',
  '🦑', // 'Кракен',
  '🐙', // ...
  '🦈', // Акула
];

export const detectSeaMonsterAppearanceDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      FIERCE_ANIMAL_ATTACKS.includes(messageType!) &&
      message.includes(ATTACK_TOKEN) &&
      message.includes(HP_TOKEN) &&
      message.includes(ATTACK_COMMAND_TOKEN)
    );
  },
  type: BotsMessageType.SEA_MONSTER,
};
