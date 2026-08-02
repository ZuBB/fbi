import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import type {
  LocationBuff,
  LocationBuffMeaningState,
  LocationBuffType,
} from '../../../../shared/protocol/location-buffs.js';

const TEXT__VALUE = ',';

const LABELS: Record<string, LocationBuffType> = {
  рідкісність: 'rareness',
  кулдаун: 'cooldown',
  хутро: 'money',
};

const SPOT_REGEX =
  /(?:знайшов|переміщується на)\s+(\p{Extended_Pictographic}(?:\uFE0F)?\s*)?([^()!]+?)\s*\(([^)]+)\)/u;
const BUFF_REGEX = /^([+-])\s*(\d+)\s*%\s*(\p{L}+)$/u;
const SEED_REGEX = /(Насіння\s+[\p{L}'’]+)/u;

const parseBuffs = (raw: string): LocationBuff[] | null => {
  const buffs: LocationBuff[] = [];

  for (const part of raw.split(TEXT__VALUE)) {
    const match = part.trim().match(BUFF_REGEX);
    if (!match) return null;

    const type = LABELS[match[3].toLowerCase()];
    if (!type) return null;

    buffs.push({ type, value: Number(match[2]) });
  }

  return buffs.length > 0 ? buffs : null;
};

export const extractLocationBuffMeaning = (
  message: string,
  messageType: BotsMessageType.INTELLIGENCE_RESULT | BotsMessageType.REPOSITION,
): StateMeaning | null => {
  const spot = message.match(SPOT_REGEX);
  if (!spot) return null;

  const buffs = parseBuffs(spot[3]);
  if (!buffs) return null;

  const seed = message.match(SEED_REGEX)?.[1] ?? null;
  const state: LocationBuffMeaningState = {
    spotEmoji: spot[1]?.trim() ?? null,
    spotName: spot[2].trim(),
    buffs,
    seed,
  };

  return { objectType: messageType, state };
};
