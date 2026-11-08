import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, кулдаун атаки! 10с ⏳'; the seconds vary.
const ATTACK_COOLDOWN_PREFIX = 'кулдаун атаки! ';
// '@gazdazubb, зараз немає боса!'
const ABSENT_MESSAGE = 'зараз немає боса!';
// '@gazdazubb, бос атакує! Не можна повернутись поки бос активний! !атака ⚔️'
const BLOCKS_RETURN_MESSAGE =
  'бос атакує! Не можна повернутись поки бос активний! !атака ⚔️';

export const detectSeaMonsterAttackCooldownDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) =>
    message.startsWith(ATTACK_COOLDOWN_PREFIX),
  type: BotsMessageType.SEA_MONSTER_ATTACK_COOLDOWN,
};

export const detectSeaMonsterAbsentDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) =>
    message === ABSENT_MESSAGE,
  type: BotsMessageType.SEA_MONSTER_ABSENT,
};

export const detectSeaMonsterBlocksReturnDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) =>
    message === BLOCKS_RETURN_MESSAGE,
  type: BotsMessageType.SEA_MONSTER_BLOCKS_RETURN,
};
