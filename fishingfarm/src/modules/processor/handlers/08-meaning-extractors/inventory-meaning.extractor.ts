import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';

export type InventoryItem = {
  name: string;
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

const INVENTORY_ITEM_REGEX = /^(?<name>.+)\sx(?<quantity>\d+)$/u;
const INVENTORY_CAPACITY_TOTAL = 180;
const LEADING_EMOJI_REGEX =
  /^(?:\p{Extended_Pictographic}(?:\uFE0F)?)+/u;

const stripLeadingVisualEmoji = (value: string) => {
  return value.replace(LEADING_EMOJI_REGEX, '').trim();
};

const parseInventoryItem = (value: string): InventoryItem | null => {
  const match = value.trim().match(INVENTORY_ITEM_REGEX);

  if (!match?.groups) {
    return null;
  }

  const name = stripLeadingVisualEmoji(match.groups.name);

  if (!name) {
    return null;
  }

  return {
    name,
    quantity: Number(match.groups.quantity),
  };
};

export const extractInventoryMeaning = (message: string): StateMeaning | null => {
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
    const item = parseInventoryItem(segment);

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
