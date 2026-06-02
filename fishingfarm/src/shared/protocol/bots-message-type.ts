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
  PROBABLE_FISH1 = 'probable-fish1',
  PROBABLE_FISH2 = 'probable-fish2',
  END_FISHING = 'end-fishing',
  CAUGHT_FISH = 'caught-fish',
  FISH = 'fish',
  REPOSITION = 'reposition',
  RETURN_FROM_FISHING = 'return-from-fishing',
  WEATHER = 'weather',
  GULL_STEAL_FISH = 'gull-steal-fish',
  PUSHED_TO_SHORE = 'pushed-to-shore',

  // WORK
  START_MINING = 'start-mining',
  STILL_MINING = 'still-mining',
  MINING_NOT_READY = 'mining-not-ready',
  START_GATHERING = 'start-gathering',
  STILL_GATHERING = 'still-gathering',
  GATHERING_NOT_READY = 'gathering-not-ready',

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
  POTION_COOKED = 'potion-cooked',

  // PROFILE
  PROFILE = 'profile',
  BUFFS_SUMMARY = 'buffs-summary',
  BUFFS_DETAILS = 'buffs-details',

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
  REQURRYING_QUEST_IN = 'requrrying-quest-in',

  // INTERACTIONS
  STEAL = 'steal',

  // OTHERS
  WELCOME = 'welcome',
  ANNOUNCEMENT = 'announcement',
  EVENT_TWO_DAY_TOURNAMENT = 'event_two_day-tournament',
  TOP_FUR_EARNERS = 'top_fur_earners',
  INTELLIGENCE_RESULT = 'intelligence-result',
  INTELLIGENCE_NOT_READY = 'intelligence-not-ready',
  ACHIEVEMENT = 'achievement',
  AQUARIUM = 'aquarium',
  GUIDE = 'guide',
  TITULUS = 'titulus',
  THIS_TITULUS_ALREADY_GONE = 'this-titulus-already-gone',
};
