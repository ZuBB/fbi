import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';

export type MarketGoodsItem = {
  name: string;
  quantity: number;
  price: number;
};

export type MarketGoodsAvailabilityState = {
  items: MarketGoodsItem[];
  malformedSegments: string[];
};

const MARKET_PREFIX = 'Базар:';
const BUY_HINT_SUFFIX_REGEX = /\s*—\s*!купити\s+<назва>\s*$/u;
const ITEM_REGEX =
  /^(?<label>.+?)\s+x(?<quantity>\d+)\s+\((?<price>\d+)💰\)\s*(?:\p{Extended_Pictographic}(?:\uFE0F)?)*\s*$/u;
const LEADING_EMOJI_REGEX =
  /^(?:\p{Extended_Pictographic}(?:\uFE0F)?)+/u;

const stripLeadingVisualEmoji = (value: string) => {
  return value.replace(LEADING_EMOJI_REGEX, '').trim();
};

const parseMarketItem = (segment: string): MarketGoodsItem | null => {
  const match = segment.match(ITEM_REGEX);

  if (!match?.groups) {
    return null;
  }

  const name = stripLeadingVisualEmoji(match.groups.label);

  if (!name) {
    return null;
  }

  return {
    name,
    quantity: Number(match.groups.quantity),
    price: Number(match.groups.price),
  };
};

export const extractMarketMeaning = (message: string): StateMeaning | null => {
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
    const item = parseMarketItem(segment);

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
