import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';

export const MESSAGE_TYPE_BY_MARKER = {
  '🚔🐟': BotsMessageType.FISHING_POLICE,
  '✅':  BotsMessageType.POLICE_CHECK_PASSED,
  // TODO subcases
  '🎣💀': BotsMessageType.FISHING_SADNESS,
  '🎣👖': BotsMessageType.FISHING_SAFETY,
  '🎣🔥': BotsMessageType.EPIC_CAUGHT,
  '🐟💥': BotsMessageType.FISH_ESCAPED,
  '🎣 🌙': BotsMessageType.PROBABLE_FISH1,
  '🎣 ☀️': BotsMessageType.PROBABLE_FISH2,
  '🎣':  BotsMessageType.FISH,

  '🏪':  BotsMessageType.GOODS_AVAILABILITY,
  '🌍':  BotsMessageType.WEEKLY_QUEST_INFO,
  '🌤️':  BotsMessageType.WEATHER,
  '🗺️':  BotsMessageType.INTELLIGENCE_RESULT,
  '💰':  BotsMessageType.GOODS_SOLD,
  '🛒':  BotsMessageType.GOODS_BOUGHT,
  '✨':  BotsMessageType.BUFFS_SUMMARY,
  '🎒':  BotsMessageType.INVENTORY,
  '⚓':  BotsMessageType.REPOSITION,
  '⛏️':  BotsMessageType.MINING,
  '🌿':  BotsMessageType.GATHERING,
  '🌾✅':  BotsMessageType.HARVEST_GATHERED,
  '🌾':  BotsMessageType.HARVEST_NOTE,
  '📢':  BotsMessageType.ANNOUNCEMENT,
  '🍾':  BotsMessageType.ADHOC_QUEST,
  '🍳':  BotsMessageType.COOK_DISH,
  '🧪':  BotsMessageType.COOK_POTION,
  '💎':  BotsMessageType.BANK_DEPOSIT,
  '🏆':  BotsMessageType.ACHIEVEMENT,
};
