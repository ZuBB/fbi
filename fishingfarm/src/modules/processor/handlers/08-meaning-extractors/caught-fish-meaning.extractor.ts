import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import type { CaughtFishMeaningState } from '../../../../shared/protocol/fish.js';
import { splitFishLabel } from './fish-label.parser.js';

// EXAMPLES:
// "зловив 🐟 Сом! +225 хутро (+34xp) 🚣5/110 🪱 ⏳17:38"
// "ЗЛОВИВ ✨ Золота рибка!!! +5065 хутро! ЛЕГЕНДАРНИЙ УЛОВ! 🏆 (+331xp) 🪱 ⏳09:41"

const BOAT_LOAD_PATTERN = /🚣\s*(\d+)\/(\d+)/u;
const CAUGHT_FISH_PATTERN = /^(?:зловив|ЗЛОВИВ)\s+([^!]+)!/u;
const FUR_PATTERN = /\+(\d+)\s*хутро/u;
const XP_PATTERN = /\(\+(\d+)xp\)/u;

const readNumber = (message: string, pattern: RegExp): number | null => {
  const value = Number(message.match(pattern)?.[1]);
  return Number.isInteger(value) ? value : null;
};

const readCaughtFish = (message: string): CaughtFishMeaningState | null => {
  const label = message.match(CAUGHT_FISH_PATTERN)?.[1];
  const fish = label ? splitFishLabel(label) : null;

  if (!fish) {
    return null;
  }

  return {
    fishEmoji: fish.emoji,
    fishName: fish.name,
    fur: readNumber(message, FUR_PATTERN),
    xp: readNumber(message, XP_PATTERN),
  };
};

const readBoatLoad = (
  message: string,
): { currentBoatLoad: number; boatCapacity: number } | null => {
  const match = message.match(BOAT_LOAD_PATTERN);
  if (!match) return null;

  const currentBoatLoad = Number(match[1]);
  const boatCapacity = Number(match[2]);
  if (
    !Number.isInteger(currentBoatLoad) ||
    !Number.isInteger(boatCapacity) ||
    boatCapacity <= 0
  ) {
    return null;
  }

  return { currentBoatLoad, boatCapacity };
};

// The boat load is missing on shore; the fish is kept either way.
export const extractCaughtFishMeaning = (
  message: string,
): StateMeaning | null => {
  const fish = readCaughtFish(message);
  const boat = readBoatLoad(message);

  if (!fish && !boat) {
    return null;
  }

  return {
    objectType: BotsMessageType.CAUGHT_FISH,
    state: { ...fish, ...boat },
  };
};
