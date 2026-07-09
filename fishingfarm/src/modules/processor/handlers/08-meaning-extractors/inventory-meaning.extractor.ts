import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  parseRawGoodsIdentity,
  resolveGoodsInternalName,
  type GoodsCatalogEntry,
  type UnknownGoodsCatalogCandidate,
} from './goods-catalog-resolver.js';

export type InventoryItem = {
  internalName: string;
  quantity: number;
};

export type InventoryState = {
  capacity: {
    used: number;
    total: number;
  };
  items: InventoryItem[];
  malformedSegments: string[];
};

type ExtractInventoryMeaningOptions = {
  goodsCatalog?: GoodsCatalogEntry[];
  onUnknownGoods?: (candidate: UnknownGoodsCatalogCandidate) => void;
};

const INVENTORY_ITEM_REGEX = /^(?<name>.+)\sx(?<quantity>\d+)$/u;
const INVENTORY_CAPACITY_TOTAL = 180;

const parseInventoryItem = (
  segment: string,
  options: ExtractInventoryMeaningOptions,
): InventoryItem | null => {
  const match = segment.trim().match(INVENTORY_ITEM_REGEX);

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
  const used = Number(capacityMatch?.groups?.used ?? 0);
  const total = Number(capacityMatch?.groups?.total ?? INVENTORY_CAPACITY_TOTAL);
  const segments = details
    .split('|')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
  const items: InventoryItem[] = [];
  const malformedSegments: string[] = [];

  for (const segment of segments) {
    const item = parseInventoryItem(segment, options);

    if (!item) {
      malformedSegments.push(segment);
      continue;
    }

    items.push(item);
  }

  return {
    objectType: BotsMessageType.INVENTORY,
    state: {
      capacity: {
        used,
        total,
      },
      items,
      malformedSegments,
    } satisfies InventoryState,
  };
};
