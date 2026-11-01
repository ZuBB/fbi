import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  EXTENDED_PRESTIGE_GROUP_PREFIX,
  LANTERNS_GROUP,
  STANDARD_GROUP,
  type AquariumFish,
  type AquariumPartMeaningState,
} from '../../../../shared/protocol/fish.js';
import { splitFishLabel } from './fish-label.parser.js';

// EXAMPLES:
// "(2/3) 🐟стандарт: 🐍Трясовинний змій, 🔥Болотяний вогник, ✦ЕП: 🐠Тропічний Окунь, …"
// "(3/3) ✦ЕП: 🐉Дракон Рифів, 🏮ліхтарі: 🐟Місячний карась, 🐟Сяйво-в'юн"

const PART_PATTERN = /^\((\d+)\/(\d+)\)\s*(.*)$/su;
const ITEM_SEPARATOR = /,\s*/u;
const SECTION_SEPARATOR = ': ';
const STANDARD_SECTION = 'стандарт';
const LANTERNS_SECTION = 'ліхтарі';
// Extended prestige; the bare `✦ЕП` is level 1.
const EXTENDED_PRESTIGE_SECTION = /^ЕП(\d*)$/u;

// Sections new to us are kept as printed.
export const toAquariumGroup = (label: string): string => {
  const section = splitFishLabel(label)?.name ?? label.trim();
  const prestige = section.match(EXTENDED_PRESTIGE_SECTION);

  if (section === STANDARD_SECTION) {
    return STANDARD_GROUP;
  }

  if (section === LANTERNS_SECTION) {
    return LANTERNS_GROUP;
  }

  if (prestige) {
    return `${EXTENDED_PRESTIGE_GROUP_PREFIX}${prestige[1] || 1}`;
  }

  return label.trim();
};

// Each part restates its section, and a new section can start mid-part.
export const extractAquariumPartMeaning = (
  message: string,
): StateMeaning | null => {
  const match = message.match(PART_PATTERN);

  if (!match) {
    return null;
  }

  const fish: AquariumFish[] = [];
  let group: string | null = null;

  for (const item of match[3].split(ITEM_SEPARATOR)) {
    const sectionEnd = item.indexOf(SECTION_SEPARATOR);
    const label =
      sectionEnd < 0 ? item : item.slice(sectionEnd + SECTION_SEPARATOR.length);

    if (sectionEnd >= 0) {
      group = toAquariumGroup(item.slice(0, sectionEnd));
    }

    const kind = splitFishLabel(label);

    if (kind) {
      fish.push({ ...kind, group });
    }
  }

  const state: AquariumPartMeaningState = {
    part: Number(match[1]),
    parts: Number(match[2]),
    fish,
  };

  return { objectType: BotsMessageType.AQUARIUM_PART, state };
};
