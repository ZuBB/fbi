import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';

type InventoryItem = {
  name: string;
  quantity: number;
};

const INVENTORY_ITEM_REGEX = /^(?<name>.+)\sx(?<quantity>\d+)$/u;
const INVENTORY_CAPACITY_TOTAL = 180;

const parseInventoryItem = (value: string): InventoryItem | null => {
  const match = value.trim().match(INVENTORY_ITEM_REGEX);

  if (!match?.groups) {
    return null;
  }

  return {
    name: match.groups.name.trim(),
    quantity: Number(match.groups.quantity),
  };
};

export const extractInventoryMeaning = (message: string): StateMeaning | null => {
  const [summary, details] = message.split(': ');
  const usedStr = summary.split('/')[0].match(/\d+/g)?.[0];
  const used = parseInt(usedStr ?? '0', 10);
  const items = details
    .split(' | ')
    .map(parseInventoryItem)
    .filter((item): item is InventoryItem => item !== null);

  return {
    objectType: BotsMessageType.INVENTORY,
    state: {
      capacity: {
        used,
        total: INVENTORY_CAPACITY_TOTAL,
      },
      items,
    },
  };
};
