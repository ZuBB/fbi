import type { ObservationsRepository } from '../../infra/db/index.js';
import type { ObservationRow } from '../../infra/db/schema.js';
import {
  MILLISECONDS_PER_MINUTE,
  MINUTES_PER_HOUR,
} from '../../shared/constants/time.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import {
  EXPEDITION_COOLDOWN_MINUTES,
  EXPEDITIONS,
  expeditionByTitle,
  type Expedition,
} from '../../shared/protocol/expeditions.js';
import { isRecord, parseMeaning, toFact } from './observed-fact.js';
import {
  ExpeditionStatus,
  type ExpeditionState,
  type Fact,
  type LevelGoods,
  type PlayerWorld,
} from './world.types.js';

type Status = Pick<ExpeditionState, 'status' | 'expedition' | 'endsAt'>;
// One good of a harvest's meaning.
type LootItem = { internalName: string; quantity: number };
// One good of a `рівень` reply's meaning.
type LevelGood = { internalName: string; need: number; have: number };

// Replies that say whether an expedition is out; the newest one counts.
const STATUS_TYPES = [
  BotsMessageType.EXPEDITION_LIST,
  BotsMessageType.EXPEDITION_STARTED,
  BotsMessageType.EXPEDITION_IN_PROGRESS,
  BotsMessageType.EXPEDITION_READY,
  BotsMessageType.EXPEDITION_LOOT,
  BotsMessageType.EXPEDITION_NONE,
];
// After these the player is past the level a harvest was gathered for.
const LEVEL_CHANGE_TYPES = [
  BotsMessageType.PLAYER_LEVELED_UP,
  BotsMessageType.PRESTIGE_BUMP,
  BotsMessageType.EXTENDED_PRESTIGE_BUMP,
];
const COOLDOWN_TYPES = [
  BotsMessageType.EXPEDITION_LOOT,
  BotsMessageType.EXPEDITION_COOLDOWN,
];
// The game shows times in whole minutes, rounded down, so each time read
// from it gets one more.
const MARGIN_MS = MILLISECONDS_PER_MINUTE;
const COOLDOWN_MS = EXPEDITION_COOLDOWN_MINUTES * MILLISECONDS_PER_MINUTE;
const MILLISECONDS_PER_HOUR = MINUTES_PER_HOUR * MILLISECONDS_PER_MINUTE;
// 'вирушив в експедицію: 🏛️Руїни! Тривалість: 3г | !експедиція статус' or
// '… Тривалість: 2г 30хв | …'
const STARTED_PATTERN =
  /^вирушив в експедицію: (?<label>[^!]+)! Тривалість: (?:(?<hours>\d+)г)?\s*(?:(?<minutes>\d+)хв)?/u;
// 'експедиція до Руїни... Залишилось: 0г 8хв'
const IN_PROGRESS_PATTERN =
  /^експедиція до (?<title>.+?)\.\.\. Залишилось: (?:(?<hours>\d+)г)?\s*(?:(?<minutes>\d+)хв)?/u;
// 'експедиція до Руїни завершена! …'
const TITLE_PATTERN = /^експедиція до (?<title>.+?) завершена!/u;
// 'кулдаун на експедицію: 29хв 🗺️'
const COOLDOWN_PATTERN =
  /^кулдаун на експедицію: (?:(?<hours>\d+)г\s*)?(?<minutes>\d+)хв/u;
const INVENTORY_FULL = 'Інвентар повний';
const VOIDED_KEY = 'voided';
const ITEMS_KEY = 'items';
const LEVEL_KEY = 'level';
const GOODS_KEY = 'goods';
const XP_KEY = 'xp';
const UNREAD_KEY = 'malformedSegments';
const IDLE: Status = {
  status: ExpeditionStatus.Idle,
  expedition: null,
  endsAt: null,
};

const timeOf = (row: ObservationRow): number => Date.parse(row.occurred_at);

const durationMs = (
  groups: Record<string, string | undefined>,
): number | null =>
  groups.hours === undefined && groups.minutes === undefined
    ? null
    : Number(groups.hours ?? 0) * MILLISECONDS_PER_HOUR +
      Number(groups.minutes ?? 0) * MILLISECONDS_PER_MINUTE;

const out = (
  row: ObservationRow,
  expedition: Expedition | null,
  leftMs: number | null,
): Status => {
  const ms =
    leftMs ?? (expedition ? expedition.minutes : 0) * MILLISECONDS_PER_MINUTE;

  return {
    status: ExpeditionStatus.Out,
    expedition: expedition?.id ?? null,
    endsAt: new Date(timeOf(row) + ms + MARGIN_MS),
  };
};

// The launch names the expedition with its icon: '🏛️Руїни'.
const launchedOf = (row: ObservationRow): Status => {
  const groups = row.text.match(STARTED_PATTERN)?.groups;
  const label = groups?.label.trim() ?? '';
  const expedition =
    EXPEDITIONS.find((candidate): boolean => label.endsWith(candidate.title)) ??
    null;

  return out(row, expedition, groups ? durationMs(groups) : null);
};

const inProgressOf = (row: ObservationRow): Status => {
  const groups = row.text.match(IN_PROGRESS_PATTERN)?.groups;
  const expedition = groups ? expeditionByTitle(groups.title) : null;

  return out(row, expedition, groups ? durationMs(groups) : null);
};

const statusOf = (row: ObservationRow): Status => {
  switch (row.type) {
    case BotsMessageType.EXPEDITION_STARTED:
      return launchedOf(row);
    case BotsMessageType.EXPEDITION_IN_PROGRESS:
      return inProgressOf(row);
    case BotsMessageType.EXPEDITION_READY: {
      const title = row.text.match(TITLE_PATTERN)?.groups?.title;

      return {
        status: ExpeditionStatus.Ready,
        expedition: title ? (expeditionByTitle(title)?.id ?? null) : null,
        endsAt: null,
      };
    }
    default:
      return IDLE;
  }
};

const cooldownUntilOf = (row: ObservationRow | null): Date | null => {
  if (!row) {
    return null;
  }

  if (row.type === BotsMessageType.EXPEDITION_LOOT) {
    return new Date(timeOf(row) + COOLDOWN_MS + MARGIN_MS);
  }

  const groups = row.text.match(COOLDOWN_PATTERN)?.groups;
  const leftMs = groups ? durationMs(groups) : null;

  return leftMs === null ? null : new Date(timeOf(row) + leftMs + MARGIN_MS);
};

const voidedOf = (row: ObservationRow): boolean => {
  const meaning = parseMeaning(row);

  return isRecord(meaning) && typeof meaning[VOIDED_KEY] === 'boolean'
    ? meaning[VOIDED_KEY]
    : row.text.includes(INVENTORY_FULL);
};

const isLootItem = (value: unknown): value is LootItem =>
  isRecord(value) &&
  typeof value.internalName === 'string' &&
  typeof value.quantity === 'number';

// A good named twice in one harvest is counted once, with both quantities.
const lootOf = (row: ObservationRow): Record<string, number> => {
  const meaning = parseMeaning(row);
  const items = isRecord(meaning) ? meaning[ITEMS_KEY] : undefined;
  const loot: Record<string, number> = {};

  if (!Array.isArray(items)) {
    return loot;
  }

  for (const item of items.filter(isLootItem)) {
    loot[item.internalName] = (loot[item.internalName] ?? 0) + item.quantity;
  }

  return loot;
};

// The player's own expedition replies, whoever typed the command.
const readExpedition = (
  observations: ObservationsRepository,
  playerId: string,
): Fact<ExpeditionState> | null => {
  const latest = observations.latest(playerId, STATUS_TYPES);

  if (!latest) {
    return null;
  }

  const loot = observations.latest(playerId, [BotsMessageType.EXPEDITION_LOOT]);
  const levelChange = observations.latest(playerId, LEVEL_CHANGE_TYPES);
  const levelChanged =
    loot !== null && levelChange !== null && timeOf(levelChange) > timeOf(loot);

  return toFact(latest, {
    ...statusOf(latest),
    cooldownUntil: cooldownUntilOf(
      observations.latest(playerId, COOLDOWN_TYPES),
    ),
    collectedAt: loot ? new Date(loot.occurred_at) : null,
    voided: loot ? voidedOf(loot) : false,
    loot: loot && !levelChanged ? lootOf(loot) : {},
  });
};

const xpOf = (value: unknown): LevelGoods['xp'] =>
  isRecord(value) &&
  typeof value.have === 'number' &&
  typeof value.need === 'number'
    ? { have: value.have, need: value.need }
    : null;

const unreadOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((segment): segment is string => typeof segment === 'string')
    : [];

const isLevelGood = (value: unknown): value is LevelGood =>
  isRecord(value) &&
  typeof value.internalName === 'string' &&
  typeof value.need === 'number' &&
  typeof value.have === 'number';

// The latest '📊 рівень N потребує' reply, goods by catalog id.
const readLevelGoods = (
  observations: ObservationsRepository,
  playerId: string,
): Fact<LevelGoods> | null => {
  const row = observations.latest(playerId, [BotsMessageType.LEVEL_GOODS]);
  const meaning = parseMeaning(row);
  const level = isRecord(meaning) ? meaning[LEVEL_KEY] : undefined;
  const goods = isRecord(meaning) ? meaning[GOODS_KEY] : undefined;

  if (!row || typeof level !== 'number' || !Array.isArray(goods)) {
    return null;
  }

  const read = goods.filter(isLevelGood);

  return toFact(row, {
    level,
    need: Object.fromEntries(
      read.map((good): [string, number] => [good.internalName, good.need]),
    ),
    have: Object.fromEntries(
      read.map((good): [string, number] => [good.internalName, good.have]),
    ),
    xp: xpOf(isRecord(meaning) ? meaning[XP_KEY] : undefined),
    unread: unreadOf(isRecord(meaning) ? meaning[UNREAD_KEY] : undefined),
  });
};

export const readExpeditionFacts = (
  observations: ObservationsRepository,
  playerId: string,
): Pick<PlayerWorld, 'expedition' | 'levelGoods'> => ({
  expedition: readExpedition(observations, playerId),
  levelGoods: readLevelGoods(observations, playerId),
});
