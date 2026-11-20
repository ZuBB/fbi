import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

type Check = MessageTypeDetector['check'];

// '🗺️' also opens sea finds and scouting results ('знайшов скарб: …',
// 'знайшов ❄️ Крижане джерело …'), which the marker table reads as
// intelligence. These replies are told apart by their exact openings and go
// before that table.
const EXPEDITION_MARKER = '🗺️';
// 'доступні експедиції: 🌴Джунглі (рів.10, 2г) | … — !експедиція <назва>'
const LIST_PREFIX = 'доступні експедиції:';
// 'вирушив в експедицію: 🏛️Руїни! Тривалість: 3г | !експедиція статус'
const STARTED_PREFIX = 'вирушив в експедицію:';
// 'експедиція до Руїни... Залишилось: 0г 8хв'
const IN_PROGRESS_PATTERN = /^експедиція до .+\.\.\. Залишилось:/u;
// 'експедиція до Руїни завершена! Напиши !експедиція забрати щоб отримати лут 🎒'
const READY_PATTERN =
  /^експедиція до .+ завершена! Напиши !експедиція забрати/u;
// 'експедиція до Печери завершена! Здобич: 🪨Сталактитx2', or
// '… Здобич: нічого 😔 | 🎒 Інвентар повний!'
const LOOT_PATTERN = /^експедиція до .+ завершена! Здобич:/u;
// The replies below carry the marker at the end, not the start.
// 'кулдаун на експедицію: 29хв 🗺️'
const COOLDOWN_PREFIX = 'кулдаун на експедицію:';
const NONE_MESSAGE = 'ти не на експедиції 🗺️';
const UNKNOWN_MESSAGE = 'невідома локація! !експедиція щоб побачити список 🗺️';
// A launch during a mine or meadow trip.
const BUSY_MESSAGE = 'ти зараз зайнятий! 🗺️';
// 'потрібен 10 рівень для експедицій! 🗺️'
const LEVEL_REQUIRED_PATTERN = /^потрібен \d+ рівень для експедицій!/u;
// '📊 @p, рівень 13 потребує: 🏺Артефакт руїн: 2/2✅ | 🪙Стародавня монета: 6/8❌'
const LEVEL_GOODS_MARKER = '📊';
const LEVEL_GOODS_PATTERN = /^рівень \d+ потребує:/u;

const markedWith =
  (marker: string, test: (message: string) => boolean): Check =>
  (message: string, messageType: string | null): boolean =>
    messageType === marker && test(message);

const marked = (test: (message: string) => boolean): Check =>
  markedWith(EXPEDITION_MARKER, test);

export const detectExpeditionListDetector: MessageTypeDetector = {
  check: marked((message): boolean => message.startsWith(LIST_PREFIX)),
  type: BotsMessageType.EXPEDITION_LIST,
};

export const detectExpeditionStartedDetector: MessageTypeDetector = {
  check: marked((message): boolean => message.startsWith(STARTED_PREFIX)),
  type: BotsMessageType.EXPEDITION_STARTED,
};

export const detectExpeditionInProgressDetector: MessageTypeDetector = {
  check: marked((message): boolean => IN_PROGRESS_PATTERN.test(message)),
  type: BotsMessageType.EXPEDITION_IN_PROGRESS,
};

export const detectExpeditionReadyDetector: MessageTypeDetector = {
  check: marked((message): boolean => READY_PATTERN.test(message)),
  type: BotsMessageType.EXPEDITION_READY,
};

export const detectExpeditionLootDetector: MessageTypeDetector = {
  check: marked((message): boolean => LOOT_PATTERN.test(message)),
  type: BotsMessageType.EXPEDITION_LOOT,
};

export const detectExpeditionCooldownDetector: MessageTypeDetector = {
  check: (message: string): boolean => message.startsWith(COOLDOWN_PREFIX),
  type: BotsMessageType.EXPEDITION_COOLDOWN,
};

export const detectExpeditionNoneDetector: MessageTypeDetector = {
  check: (message: string): boolean => message === NONE_MESSAGE,
  type: BotsMessageType.EXPEDITION_NONE,
};

export const detectExpeditionUnknownDetector: MessageTypeDetector = {
  check: (message: string): boolean => message === UNKNOWN_MESSAGE,
  type: BotsMessageType.EXPEDITION_UNKNOWN,
};

export const detectExpeditionBusyDetector: MessageTypeDetector = {
  check: (message: string): boolean => message === BUSY_MESSAGE,
  type: BotsMessageType.EXPEDITION_BUSY,
};

export const detectExpeditionLevelRequiredDetector: MessageTypeDetector = {
  check: (message: string): boolean => LEVEL_REQUIRED_PATTERN.test(message),
  type: BotsMessageType.EXPEDITION_LEVEL_REQUIRED,
};

export const detectLevelGoodsDetector: MessageTypeDetector = {
  check: markedWith(LEVEL_GOODS_MARKER, (message): boolean =>
    LEVEL_GOODS_PATTERN.test(message),
  ),
  type: BotsMessageType.LEVEL_GOODS,
};

// The '🗺️' replies, which must run before the marker table.
export const EXPEDITION_MARKED_DETECTORS: readonly MessageTypeDetector[] = [
  detectExpeditionListDetector,
  detectExpeditionStartedDetector,
  detectExpeditionInProgressDetector,
  detectExpeditionReadyDetector,
  detectExpeditionLootDetector,
];

export const EXPEDITION_REPLY_DETECTORS: readonly MessageTypeDetector[] = [
  detectExpeditionCooldownDetector,
  detectExpeditionNoneDetector,
  detectExpeditionUnknownDetector,
  detectExpeditionBusyDetector,
  detectExpeditionLevelRequiredDetector,
  detectLevelGoodsDetector,
];
