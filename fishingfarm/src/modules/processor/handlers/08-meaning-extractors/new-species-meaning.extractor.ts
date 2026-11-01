import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import type { NewSpeciesMeaningState } from '../../../../shared/protocol/fish.js';
import { splitFishLabel } from './fish-label.parser.js';

// EXAMPLE: "НОВИЙ ВИД для акваріуму: 🌴 Мангровий Бичок! (40/69) 🏛️"

const NEW_SPECIES_PATTERN = /НОВИЙ ВИД для акваріуму:\s*([^!]+)!/u;
const PROGRESS_PATTERN = /\((\d+)\/(\d+)\)/u;

const toCount = (value: string | undefined): number | null => {
  const count = Number(value);
  return value !== undefined && Number.isInteger(count) ? count : null;
};

export const extractNewSpeciesMeaning = (
  message: string,
): StateMeaning | null => {
  const label = message.match(NEW_SPECIES_PATTERN)?.[1];
  const fish = label ? splitFishLabel(label) : null;

  if (!fish) {
    return null;
  }

  const progress = message.match(PROGRESS_PATTERN);
  const state: NewSpeciesMeaningState = {
    fishEmoji: fish.emoji,
    fishName: fish.name,
    caughtKinds: toCount(progress?.[1]),
    totalKinds: toCount(progress?.[2]),
  };

  return { objectType: BotsMessageType.NEW_SPECIES_CAUGHT, state };
};
