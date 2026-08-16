import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';

const BOAT_LOAD_PATTERN = /🚣\s*(\d+)\/(\d+)/u;

export const extractCaughtFishMeaning = (
  message: string,
): StateMeaning | null => {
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

  return {
    objectType: BotsMessageType.CAUGHT_FISH,
    state: { isBoatFull: currentBoatLoad >= boatCapacity },
  };
};
