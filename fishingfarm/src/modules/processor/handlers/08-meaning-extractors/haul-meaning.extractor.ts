import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  parseInventoryItem,
  type ExtractInventoryMeaningOptions,
  type InventoryItem,
} from './inventory-meaning.extractor.js';

export type HaulState = {
  items: InventoryItem[];
  malformedSegments: string[];
};

const HAUL_STATE = 'haul';
const FIELD_SEPARATOR = ' | ';
// '🪸Коралова ягода x2'; the last item is followed by the tool: '🔥Кремінь x1 🪏'
const HAUL_ITEM_REGEX = /^(?<name>.+?)\sx(?<quantity>\d+)(?:\s+\S+)?$/u;

// 'повернувся з шахти! +265💰 | 🪨камінь x4 | 🪱Черв'як x1 | 🔥Кремінь x1 🪏'
// The first segment is the fur earned; every other one is an item brought back.
export const extractHaulMeaning = (
  message: string,
  options: ExtractInventoryMeaningOptions = {},
): StateMeaning => {
  const [, ...segments] = message.split(FIELD_SEPARATOR);
  const items: InventoryItem[] = [];
  const malformedSegments: string[] = [];

  for (const segment of segments) {
    const item = parseInventoryItem(segment, HAUL_ITEM_REGEX, options);

    if (item) {
      items.push(item);
    } else {
      malformedSegments.push(segment);
    }
  }

  return {
    objectType: HAUL_STATE,
    state: { items, malformedSegments } satisfies HaulState,
  };
};
