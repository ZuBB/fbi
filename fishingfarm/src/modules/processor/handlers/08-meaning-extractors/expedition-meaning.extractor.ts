import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  expeditionByTitle,
  type ExpeditionId,
} from '../../../../shared/protocol/expeditions.js';
import {
  parseRawGoodsIdentity,
  resolveGoodsInternalName,
} from './goods-catalog-resolver.js';
import {
  parseInventoryItem,
  type ExtractInventoryMeaningOptions,
  type InventoryItem,
} from './inventory-meaning.extractor.js';

export type ExpeditionLootState = {
  // Null when the title is not one the game data knows.
  expedition: ExpeditionId | null;
  items: InventoryItem[];
  // The inventory was full and the loot is gone.
  voided: boolean;
  malformedSegments: string[];
};

export type LevelGood = {
  internalName: string;
  have: number;
  need: number;
};

export type LevelGoodsState = {
  level: number;
  // Only while it is short; the reply leaves it out once the XP is there.
  xp: { have: number; need: number } | null;
  goods: LevelGood[];
  malformedSegments: string[];
};

const LOOT_STATE = 'expedition-loot';
const LEVEL_GOODS_STATE = 'level-goods';
// 'експедиція до Печери завершена! Здобич: 💠Печерний діамантx1 🪨Сталактитx2'
const LOOT_PATTERN =
  /^експедиція до (?<title>.+?) завершена! Здобич: (?<loot>.*?)(?: \| (?<note>.*))?$/u;
// Items follow each other with only a space between: '💧Підземна водаx1'.
const LOOT_ITEM_PATTERN = /\S.*?x\d+(?=\s|$)/gu;
const LOOT_ITEM_REGEX = /^(?<name>.+?)x(?<quantity>\d+)$/u;
// 'Здобич: нічого 😔'
const NOTHING = 'нічого';
const INVENTORY_FULL = 'Інвентар повний';
// 'рівень 13 потребує: 🏺Артефакт руїн: 2/2✅ | 🪙Стародавня монета: 6/8❌'
const LEVEL_GOODS_PATTERN = /^рівень (?<level>\d+) потребує: (?<goods>.*)$/u;
const LEVEL_GOOD_REGEX = /^(?<name>.+?): (?<have>\d+)\/(?<need>\d+)/u;
// 'XP: 50,209/58,000'
const LEVEL_XP_REGEX = /^XP: (?<have>[\d,]+)\/(?<need>[\d,]+)$/u;
const THOUSANDS = /,/gu;
const FIELD_SEPARATOR = ' | ';

const wholeNumber = (value: string): number =>
  Number(value.replace(THOUSANDS, ''));

// One '🏺Артефакт руїн: 2/2✅'; an unknown good is reported as a candidate.
const levelGoodOf = (
  segment: string,
  options: ExtractInventoryMeaningOptions,
): LevelGood | null => {
  const good = segment.trim().match(LEVEL_GOOD_REGEX)?.groups;

  if (!good) {
    return null;
  }

  const identity = parseRawGoodsIdentity(good.name);
  const internalName = resolveGoodsInternalName(
    identity,
    options.goodsCatalog ?? [],
  );

  if (!internalName) {
    options.onUnknownGoods?.({ ...identity, rawSegment: segment });
    return null;
  }

  return { internalName, have: Number(good.have), need: Number(good.need) };
};

// What `експедиція забрати` brought back, by catalog name.
export const extractExpeditionLootMeaning = (
  message: string,
  options: ExtractInventoryMeaningOptions = {},
): StateMeaning | null => {
  const match = message.match(LOOT_PATTERN);

  if (!match?.groups) {
    return null;
  }

  const { title, loot, note } = match.groups;
  const items: InventoryItem[] = [];
  const malformedSegments: string[] = [];
  const segments = loot.trim().startsWith(NOTHING)
    ? []
    : [...loot.matchAll(LOOT_ITEM_PATTERN)].map((found): string => found[0]);

  for (const segment of segments) {
    const item = parseInventoryItem(segment, LOOT_ITEM_REGEX, options);

    if (item) {
      items.push(item);
    } else {
      malformedSegments.push(segment);
    }
  }

  return {
    objectType: LOOT_STATE,
    state: {
      expedition: expeditionByTitle(title)?.id ?? null,
      items,
      voided: note?.includes(INVENTORY_FULL) ?? false,
      malformedSegments,
    } satisfies ExpeditionLootState,
  };
};

// What `!рівень` still needs for the next level, by catalog name.
export const extractLevelGoodsMeaning = (
  message: string,
  options: ExtractInventoryMeaningOptions = {},
): StateMeaning | null => {
  const match = message.match(LEVEL_GOODS_PATTERN);

  if (!match?.groups) {
    return null;
  }

  const goods: LevelGood[] = [];
  const malformedSegments: string[] = [];
  let xp: LevelGoodsState['xp'] = null;

  for (const segment of match.groups.goods.split(FIELD_SEPARATOR)) {
    const short = segment.trim().match(LEVEL_XP_REGEX)?.groups;
    const good = short ? null : levelGoodOf(segment, options);

    if (short) {
      xp = { have: wholeNumber(short.have), need: wholeNumber(short.need) };
    } else if (good) {
      goods.push(good);
    } else {
      malformedSegments.push(segment);
    }
  }

  return {
    objectType: LEVEL_GOODS_STATE,
    state: {
      level: Number(match.groups.level),
      xp,
      goods,
      malformedSegments,
    } satisfies LevelGoodsState,
  };
};
