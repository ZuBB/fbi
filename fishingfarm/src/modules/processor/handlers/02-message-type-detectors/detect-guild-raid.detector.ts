import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const GUILD_MARKER = '⚔️';
const WON_MARKER = '🏆';
// '⚔️ Гільдія ⚔️ РибоАгроРейх починає рейд на 🗿 Морський Голем (тір 1)! Бій
// через 2 хвилин. Учасники: gazdazubb, papagelu, ...'
const SUMMONED_TOKEN = ' починає рейд на ';
const SUMMONED_WAIT_TOKEN = '! Бій через ';
// '⚔️ РЕЙД ПОЧАВСЯ! 🗿 Морський Голем (тір 1) | HP: 15000 | Гільдія: ...'
const STARTED_PREFIX = 'РЕЙД ПОЧАВСЯ! ';
// '@linenmornings завдає 84 шкоди! 🗿 HP: 14916/15000'
const TOOK_HIT_PATTERN = /^завдає \d+ шкоди! .+ HP: \d+\/\d+$/u;
// '@thirdfile, кулдаун! Зачекай 10с.'; logs show it only during a raid.
const ATTACK_COOLDOWN_PREFIX = 'кулдаун! Зачекай ';
// '🏆 ⚔️ РибоАгроРейх перемогли боса! Кожен отримав 3000 хутра + лут! ...'
const WON_TOKEN = ' перемогли боса! ';

export const detectGuildRaidSummonedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === GUILD_MARKER &&
    message.includes(SUMMONED_TOKEN) &&
    message.includes(SUMMONED_WAIT_TOKEN),
  type: BotsMessageType.GUILD_RAID_SUMMONED,
};

export const detectGuildRaidStartedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === GUILD_MARKER && message.startsWith(STARTED_PREFIX),
  type: BotsMessageType.GUILD_RAID_STARTED,
};

export const detectGuildRaidBossTookHitDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) =>
    TOOK_HIT_PATTERN.test(message),
  type: BotsMessageType.GUILD_RAID_BOSS_TOOK_HIT,
};

export const detectGuildRaidAttackCooldownDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) =>
    message.startsWith(ATTACK_COOLDOWN_PREFIX),
  type: BotsMessageType.GUILD_RAID_ATTACK_COOLDOWN,
};

export const detectGuildRaidWonDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    (messageType?.startsWith(WON_MARKER) ?? false) &&
    message.includes(WON_TOKEN),
  type: BotsMessageType.GUILD_RAID_WON,
};
