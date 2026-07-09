import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  parseRawGoodsIdentity,
  resolveGoodsInternalName,
  type GoodsCatalogEntry,
  type UnknownGoodsCatalogCandidate,
} from './goods-catalog-resolver.js';

export type MarketGoodsItem = {
  internalName: string;
  quantity: number;
  price: number;
};

export type MarketGoodsAvailabilityState = {
  items: MarketGoodsItem[];
  malformedSegments: string[];
};

type ExtractMarketMeaningOptions = {
  goodsCatalog?: GoodsCatalogEntry[];
  onUnknownGoods?: (candidate: UnknownGoodsCatalogCandidate) => void;
};

const MARKET_PREFIX = 'Базар:';
const BUY_HINT_SUFFIX_REGEX = /\s*—\s*!купити\s+<назва>\s*$/u;
const ITEM_REGEX =
  /^(?<label>.+?)\s+x(?<quantity>\d+)\s+\((?<price>\d+)💰\)\s*(?:\p{Extended_Pictographic}(?:\uFE0F)?)*\s*$/u;

const parseMarketItem = (
  segment: string,
  options: ExtractMarketMeaningOptions,
): MarketGoodsItem | null => {
  const match = segment.match(ITEM_REGEX);

  if (!match?.groups) {
    return null;
  }

  const identity = parseRawGoodsIdentity(match.groups.label);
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
    price: Number(match.groups.price),
  };
};

export const extractMarketMeaning = (
  message: string,
  options: ExtractMarketMeaningOptions = {},
): StateMeaning | null => {
  if (!message.startsWith(MARKET_PREFIX)) {
    return null;
  }

  const body = message
    .slice(MARKET_PREFIX.length)
    .replace(BUY_HINT_SUFFIX_REGEX, '')
    .trim();
  const segments = body
    .split('|')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
  const items: MarketGoodsItem[] = [];
  const malformedSegments: string[] = [];

  for (const segment of segments) {
    const item = parseMarketItem(segment, options);

    if (!item) {
      malformedSegments.push(segment);
      continue;
    }

    items.push(item);
  }

  return {
    objectType: BotsMessageType.GOODS_AVAILABILITY,
    state: {
      items,
      malformedSegments,
    } satisfies MarketGoodsAvailabilityState,
  };
};
