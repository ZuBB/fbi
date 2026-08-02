import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import { SOURCE_BUFFS_STATE_PREFIX } from '../../../../shared/protocol/current-buffs.js';
import { parseBuffEffects } from './buff-effects.parser.js';

const FISHING_ROD_ICON = '🎣';
const CROWN_ICON = '👑';
const HAT_ICON = '🎩';
const BOOTS_ICON = '🥾';
const PANTS_ICON = '👖';
const CHAIR_ICON = '🪑';
const GLOVES_ICON = '🧤';
const SWORD_ICON = '🗡️';
const FEATHER_ICON = '🪶';
const RING_ICON = '💍';

const EQUIPMENT_ROD_VALUE = 'equipment:rod';
const EQUIPMENT_HAT_VALUE = 'equipment:hat';
const EQUIPMENT_BOOTS_VALUE = 'equipment:boots';
const EQUIPMENT_PANTS_VALUE = 'equipment:pants';
const EQUIPMENT_CHAIR_VALUE = 'equipment:chair';
const EQUIPMENT_GLOVES_VALUE = 'equipment:gloves';
const EQUIPMENT_HARPOON_VALUE = 'equipment:harpoon';
const EQUIPMENT_AMULET_VALUE = 'equipment:amulet';
const EQUIPMENT_RING_VALUE = 'equipment:ring';
const REPLACE_VALUE = 'replace';

const getEquipmentSource = (
  message: string,
):
  | 'equipment:rod'
  | 'equipment:hat'
  | 'equipment:boots'
  | 'equipment:pants'
  | 'equipment:chair'
  | 'equipment:gloves'
  | 'equipment:harpoon'
  | 'equipment:amulet'
  | 'equipment:ring'
  | null => {
  const icon = [
    '🎣',
    '👑',
    '🎩',
    '🥾',
    '👖',
    '🪑',
    '🧤',
    '🗡️',
    '🪶',
    '💍',
  ].find((candidate): boolean => message.includes(candidate));

  switch (icon) {
    case FISHING_ROD_ICON:
      return EQUIPMENT_ROD_VALUE;
    case CROWN_ICON:
    case HAT_ICON:
      return EQUIPMENT_HAT_VALUE;
    case BOOTS_ICON:
      return EQUIPMENT_BOOTS_VALUE;
    case PANTS_ICON:
      return EQUIPMENT_PANTS_VALUE;
    case CHAIR_ICON:
      return EQUIPMENT_CHAIR_VALUE;
    case GLOVES_ICON:
      return EQUIPMENT_GLOVES_VALUE;
    case SWORD_ICON:
      return EQUIPMENT_HARPOON_VALUE;
    case FEATHER_ICON:
      return EQUIPMENT_AMULET_VALUE;
    case RING_ICON:
      return EQUIPMENT_RING_VALUE;
    default:
      return null;
  }
};

export const extractEquipmentBoughtMeaning = (
  message: string,
  observedAt: string,
): StateMeaning | null => {
  const source = getEquipmentSource(message);
  if (!source) return null;
  const effects = parseBuffEffects(message, source, null);
  return effects.length
    ? {
        objectType: `${SOURCE_BUFFS_STATE_PREFIX}${source}`,
        state: {
          mode: REPLACE_VALUE,
          source,
          observedAt,
          validTill: null,
          effects,
        },
      }
    : null;
};
