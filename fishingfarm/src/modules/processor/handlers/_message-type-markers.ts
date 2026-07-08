import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';

export const MESSAGE_TYPE_BY_MARKER = {
  /*
  // 🎣✨ @gazdazubb ЗЛОВИВ 🦑 Кракен!!! +18483 хутро! ЛЕГЕНДАРНИЙ УЛОВ! 🏆 (+670xp) 🚣14/110 ⏳23:47
  '🎣✨': BotsMessageType.CAUGHT_FISH_LEGENDARY,
  // 🎣🔥 @gazdazubb зловив 🐡 Білуга! +2218 хутро! Епічний улов! 💎 (+168xp) 🚣6/110 ⏳23:24
  '🎣🔥': BotsMessageType.CAUGHT_FISH_EPIC,
  // 🎣 @gazdazubb зловив 🐠 Форель! +514 хутро! Рідкісна риба! 🌟 (+84xp) 🚣8/110 ⏳23:30
  '🎣':  BotsMessageType.CAUGHT_FISH_RARE,
  // 🎣 @gazdazubb зловив 🐟 Сазан! +386 хутро (+34xp) 📈x1.5 🚣12/110 ⏳23:41
  '🎣':  BotsMessageType.CAUGHT_FISH_REGULAR,
  // 🎣 @papagelu зловив 🐟 Сом! +212 хутро (+16xp) 🚣2/110 🪱 ⏳00:27
  '🎣':  BotsMessageType.CAUGHT_FISH_REGULAR,
  */

  '🚔🐟': BotsMessageType.FISHING_POLICE,
  '✅':  BotsMessageType.POLICE_CHECK_PASSED,
  // TODO subcases
  '🎣💀': BotsMessageType.FISHING_SADNESS,
  '🎣👖': BotsMessageType.FISHING_SAFETY,
  '🐟💥': BotsMessageType.FISH_ESCAPED,
  '🎣 🌙': BotsMessageType.PROBABLE_FISH_DURING_NIGHT,
  '🎣 ☀️': BotsMessageType.PROBABLE_FISH_DURING_DAY,

  '🌍':  BotsMessageType.WEEKLY_QUEST_INFO,
  '🌤️':  BotsMessageType.WEATHER,
  '🗺️':  BotsMessageType.INTELLIGENCE_RESULT,
  '💰':  BotsMessageType.GOODS_SOLD,
  '🛒':  BotsMessageType.GOODS_BOUGHT,
  '✨':  BotsMessageType.BUFFS_SUMMARY,
  '🎒':  BotsMessageType.INVENTORY,
  '⚓':  BotsMessageType.REPOSITION,
  '⛏️':  BotsMessageType.START_MINING,
  '💎⛏️':  BotsMessageType.START_MINING,
  '🌿':  BotsMessageType.START_GATHERING,
  '💎🌿':  BotsMessageType.START_GATHERING,
  '🌾✅':  BotsMessageType.HARVEST_GATHERED,
  '🌾':  BotsMessageType.HARVEST_NOTE,
  '📢':  BotsMessageType.ANNOUNCEMENT,
  '🍳':  BotsMessageType.COOK_MEAL,
  '🧪':  BotsMessageType.COOK_POTION,
  '💎':  BotsMessageType.BANK_DEPOSIT,
  // TODO: This trophy marker is too broad; add specific trophy-message detectors before generic marker detectors.
  // '🏆':  BotsMessageType.ACHIEVEMENT,
  '🐠':  BotsMessageType.NEW_SPECIES_CAUGHT,
  '🏛️':  BotsMessageType.AQUARIUM,
  // Each level of improving a house has its own icon/message type.
  '🏚️': BotsMessageType.HOME,
  '🏘️': BotsMessageType.HOME,
  '🏰': BotsMessageType.HOME,
  '🎁': BotsMessageType.DAILY_BONUS,
  // TODO test this
  '🍲': BotsMessageType.COOK_MEAL,
  '🌱': BotsMessageType.GARDEN,
  '🥀': BotsMessageType.HARVEST_ROTTED,
  '🚣': BotsMessageType.RETURN_FROM_FISHING,
  '🍾':  BotsMessageType.BOTTLE_QUEST,
  '📜':  BotsMessageType.BOTTLE_QUEST_NEXT_PHASE,
  '📜✅': BotsMessageType.BOTTLE_QUEST_COMPLETED,
  '❌': BotsMessageType.BOTTLE_QUEST_CANCELLED,
  '🔍': BotsMessageType.CLUE_FOUND,
  '🏦': BotsMessageType.BANK,
  '📋✅': BotsMessageType.DAILY_QUEST_COMPLETED,
  '🦝': BotsMessageType.ROBBERY,
  '🚫': BotsMessageType.SPAM,
  '🎓': BotsMessageType.LEARNING,
  '👑': BotsMessageType.TITULUS,
};
