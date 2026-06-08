// https://bot.neohomka.com/guide

export enum BotsMessageType {
  MISSING_TYPE = 'missing-type',
  UNKNOWN_TYPE = 'unknown-type',

  // FISHING
  FISHING_POLICE = 'fishing-police',
  POLICE_CHECK_PASSED = 'police-check-passed',
  FISHING_SAFETY = 'fishing-safety',
  FISHING_SADNESS = 'fishing-sadness',
  EPIC_CAUGHT = 'epic-caught',
  LEGENDARY_CAUGHT = 'legendary-caught',
  ROD_NOT_READY = 'rod-not-ready',
  SUMMARY_OF_CATCH = 'summary-of-catch',
  FISH_ESCAPED = 'fish-escaped',
  PROBABLE_FISH_DURING_DAY = 'probable-fish-during-day',
  PROBABLE_FISH_DURING_NIGHT = 'probable-fish-during-night',
  END_FISHING = 'end-fishing',
  CAUGHT_FISH = 'caught-fish',
  ACTION_REQUIRES_SAILING = 'action-requires-sailing',
  FISH = 'fish',
  REPOSITION = 'reposition',
  RETURN_FROM_FISHING = 'return-from-fishing',
  BOAT_DETAILS = 'boat-details',
  BOAT_IMPROVED = 'boat-improved',
  BOAT_LEFT_MARINA = 'boat-left-marina',
  GULL_STEAL_FISH = 'gull-steal-fish',
  PUSHED_TO_SHORE = 'pushed-to-shore',

  // WORK
  START_MINING = 'start-mining',
  ALREADY_MINING = 'already-mining',
  MINING_NOT_READY = 'mining-not-ready',
  STILL_BUSY_WITH_MINING = 'still-busy-with-mining',
  SHOVEL_IMPROVED = 'shovel-improved',
  START_GATHERING = 'start-gathering',
  ALREADY_GATHERING = 'already-gathering',
  GATHERING_NOT_READY = 'gathering-not-ready',
  STILL_BUSY_WITH_GATHERING = 'still-busy-with-gathering',
  SICKLE_IMPROVED = 'sickle-improved',

  // FARMING
  GARDEN = 'garden',
  GARDEN_IMPROVED = 'garden-improved',
  SEED_PLANTED = 'seed-planted',
  HARVEST_NOTE = 'harvest-note',
  HARVEST_GATHERED = 'harvest-gathered',
  HARVEST_ROTTED = 'harvest-rotted',
  NO_HARVEST_YET = 'no-harvest-yet',

  // RESOURCES
  INVENTORY = 'inventory',
  GOODS_AVAILABILITY = 'goods-availability',
  GOODS_SOLD = 'sold-goods',
  GOODS_BOUGHT = 'goods-bought',

  // CRAFTING
  COOK_MEAL = 'cook-meal',
  COOK_POTION = 'cook-potion',
  MEAL_COOKED = 'meal-cooked',
  GREEN_SALAD_PREPARED = 'green-salad-prepared',
  SPICY_SNACK_PREPARED = 'spicy-snack-prepared',
  POTION_COOKED = 'potion-cooked',

  // PROFILE
  PROFILE = 'profile',
  BUFFS_SUMMARY = 'buffs-summary',
  BUFFS_DETAILS = 'buffs-details',
  PLAYER_LEVELED_UP = 'player-leveled-up',
  PRESTIGE_BUMP = 'prestige-bump',

  // BUILDINGS
  BANK = 'bank',
  BANK_DEPOSIT = 'bank-deposit',
  HOME = 'home',

  // QUESTS
  DAILY_BONUS = 'daily-bonus',
  DAILY_QUEST_OPTIONS = 'daily-quest-options',
  DAILY_QUEST_CONFIRMED = 'daily-quest-confirmed',
  DAILY_QUEST_STATUS = 'daily-quest-status',
  DAILY_QUEST_COMPLETED = 'daily-quest-completed',
  WEEKLY_QUEST_INFO = 'weekly-quest-info',
  BOTTLE_QUEST = 'bottle-quest',
  BOTTLE_QUEST_STATUS = 'bottle-quest-status',
  BOTTLE_QUEST_NEXT_PHASE = 'bottle-quest-next-phase',
  BOTTLE_QUEST_COMPLETED = 'bottle-quest-completed',
  CLUE_FOUND = 'clue-found',
  REQURRYING_QUEST_IN = 'requrrying-quest-in',

  // INTERACTIONS
  ROBBERY = 'robbery',
  ROBBERY_BUSTED = 'robbery-busted',
  ROBBERY_NOT_READY = 'robbery-not-ready',
  GUILD = 'guild',
  GUILDS_BANK_DEPOSITED = 'guilds-bank-deposited',
  NOT_ENOUGH_MEMBERS_FOR_RAID = 'not-enough-members-for-raid',
  MIGHTY_OCTOPUS = 'mighty-octopus',
  CRAZY_SHARK = 'crazy-shark',

  // OTHERS
  WELCOME = 'welcome',
  ANNOUNCEMENT = 'announcement',
  DAILY_CUP_STATUS = 'daily-cup-status',
  DAILY_CUP_RESULTS = 'daily-cup-results',
  WEEKLY_CUP_STATUS = 'weekly-cup-status',
  WEEKLY_CUP_RESULTS = 'weekly-cup-results',
  TWO_DAY_EVENT = 'two-day-event',
  TOP_FUR_EARNERS = 'top_fur_earners',
  TOP_XP_EARNERS = 'top_xp_earners',
  INTELLIGENCE_RESULT = 'intelligence-result',
  INTELLIGENCE_NOT_READY = 'intelligence-not-ready',
  ACHIEVEMENTS = 'achievements',
  NEW_SPECIES_CAUGHT = 'new-species-caught',
  AQUARIUM = 'aquarium',
  GUIDE = 'guide',
  HINT_FROM_STRANGER = 'hint-from-stranger',
  LEARNING = 'learning',
  TITULUS = 'titulus',
  THIS_TITULUS_ALREADY_GONE = 'this-titulus-already-gone',
  SPAM = 'spam',
  WEATHER = 'weather',
};
