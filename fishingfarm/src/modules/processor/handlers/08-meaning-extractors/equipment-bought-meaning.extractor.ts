import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import { SOURCE_BUFFS_STATE_PREFIX } from '../../../../shared/protocol/current-buffs.js';
import { parseBuffEffects } from './buff-effects.parser.js';

const getEquipmentSource = (message: string): "equipment:rod" | "equipment:hat" | "equipment:boots" | "equipment:pants" | "equipment:chair" | "equipment:gloves" | "equipment:harpoon" | "equipment:amulet" | "equipment:ring" | null => {
  const icon = ['🎣', '👑', '🎩', '🥾', '👖', '🪑', '🧤', '🗡️', '🪶', '💍']
    .find((candidate): boolean => message.includes(candidate));

  switch (icon) {
    case '🎣': return 'equipment:rod';
    case '👑':
    case '🎩': return 'equipment:hat';
    case '🥾': return 'equipment:boots';
    case '👖': return 'equipment:pants';
    case '🪑': return 'equipment:chair';
    case '🧤': return 'equipment:gloves';
    case '🗡️': return 'equipment:harpoon';
    case '🪶': return 'equipment:amulet';
    case '💍': return 'equipment:ring';
    default: return null;
  }
};

export const extractEquipmentBoughtMeaning = (
  message: string,
  observedAt: string,
): StateMeaning | null => {
  const source = getEquipmentSource(message);
  if (!source) return null;
  const effects = parseBuffEffects(message, source, null);
  return effects.length ? {
    objectType: `${SOURCE_BUFFS_STATE_PREFIX}${source}`,
    state: { mode: 'replace', source, observedAt, validTill: null, effects },
  } : null;
};
