import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  parseRawGoodsIdentity,
  resolveGoodsInternalName,
  type GoodsCatalogEntry,
  type UnknownGoodsCatalogCandidate,
} from './goods-catalog-resolver.js';

const FIELD_SEPARATOR = '|';

export type InventoryItem = {
  internalName: string;
  quantity: number;
};

export type InventoryState = {
  // Null when the reply did not say; nothing guesses the free space then.
  capacity: {
    used: number;
    total: number;
  } | null;
  items: InventoryItem[];
  malformedSegments: string[];
};

export type ExtractInventoryMeaningOptions = {
  goodsCatalog?: GoodsCatalogEntry[];
  onUnknownGoods?: (candidate: UnknownGoodsCatalogCandidate) => void;
};

const LEGACY_INVENTORY_ITEM_REGEX = /^(?<name>.+)\sx(?<quantity>\d+)$/u;
const COMPACT_INVENTORY_ITEM_REGEX = /^(?<name>.+?)(?<quantity>\d+)$/u;
// The whole item list of an empty inventory: "🎒 @login (0/54): порожній".
const EMPTY_INVENTORY_MARKER = 'порожній';

export const parseInventoryItem = (
  segment: string,
  itemRegex: RegExp,
  options: ExtractInventoryMeaningOptions,
): InventoryItem | null => {
  const match = segment.trim().match(itemRegex);

  if (!match?.groups) {
    return null;
  }

  const identity = parseRawGoodsIdentity(match.groups.name);
  const internalName = resolveGoodsInternalName(
    identity,
    options.goodsCatalog ?? [],
  );

  if (!internalName) {
    options.onUnknownGoods?.({
      ...identity,
      rawSegment: segment,
    });
    return null;
  }

  return {
    internalName,
    quantity: Number(match.groups.quantity),
  };
};

const parseLegacyInventorySegments = (details: string): string[] => {
  return details.split(FIELD_SEPARATOR);
};

const parseCompactInventorySegments = (details: string): string[] => {
  return details.split(/\s+/u);
};

// oxlint-disable-next-line complexity
export const extractInventoryMeaning = (
  message: string,
  options: ExtractInventoryMeaningOptions = {},
): StateMeaning | null => {
  const detailsStart = message.indexOf(':');

  if (detailsStart === -1) {
    return null;
  }

  const summary = message.slice(0, detailsStart);
  const details = message.slice(detailsStart + 1);
  const capacityMatch = summary.match(/(?<used>\d+)\/(?<total>\d+)/u);
  const isEmpty = details.trim() === EMPTY_INVENTORY_MARKER;
  const isLegacyFormat = details.includes('|') || /\sx\d+/u.test(details);
  const itemRegex = isLegacyFormat
    ? LEGACY_INVENTORY_ITEM_REGEX
    : COMPACT_INVENTORY_ITEM_REGEX;
  const segments = (
    isLegacyFormat
      ? parseLegacyInventorySegments(details)
      : parseCompactInventorySegments(isEmpty ? '' : details)
  )
    .map((segment): string => segment.trim())
    .filter((segment): boolean => segment.length > 0);
  const items: InventoryItem[] = [];
  const malformedSegments: string[] = [];

  for (const segment of segments) {
    const item = parseInventoryItem(segment, itemRegex, options);

    if (!item) {
      malformedSegments.push(segment);
      continue;
    }

    items.push(item);
  }

  return {
    objectType: BotsMessageType.INVENTORY,
    state: {
      capacity: capacityMatch?.groups
        ? {
            used: Number(capacityMatch.groups.used),
            total: Number(capacityMatch.groups.total),
          }
        : null,
      items,
      malformedSegments,
    } satisfies InventoryState,
  };
};
