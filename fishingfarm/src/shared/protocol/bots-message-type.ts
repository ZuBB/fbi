// https://bot.neohomka.com/guide

export enum BotsMessageType {
  MISSING_TYPE = 'missing-type',
  UNKNOWN_TYPE = 'unknown-type',

  // FISHING
  FISHING_POLICE = 'fishing-police',
  POLICE_CHECK_PASSED = 'police-check-passed',
  POLICE_CHECK_MISSED = 'police-check-missed',
  POLICE_CHECK_WAITING = 'police-check-waiting',
  FISHING_SAFETY = 'fishing-safety',
  // A bad catch that mutes the player: '🎣💀 … мут 5 хв!'.
  FISHING_MUTE_PENALTY = 'fishing-mute-penalty',
  // A bad catch that only slows the rod: '🎣💀 … кулдаун рибалки x2!'.
  FISHING_COOLDOWN_PENALTY = 'fishing-cooldown-penalty',
  CAUGHT_FISH_REGULAR = 'caught-fish-regular',
  CAUGHT_FISH_RARE = 'caught-fish-rare',
  CAUGHT_FISH_EPIC = 'caught-fish-epic',
  CAUGHT_FISH_LEGENDARY = 'caught-fish-legendary',
  CAUGHT_TRASH = 'caught-trash',
  ROD_NOT_READY = 'rod-not-ready',
  SUMMARY_OF_CATCH = 'summary-of-catch',
  FISH_ESCAPED = 'fish-escaped',
  PROBABLE_FISH_DURING_DAY = 'probable-fish-during-day',
  PROBABLE_FISH_DURING_NIGHT = 'probable-fish-during-night',
  END_FISHING = 'end-fishing',
  CAUGHT_FISH = 'caught-fish',
  ACTION_REQUIRES_SAILING = 'action-requires-sailing',
  ACTION_REQUIRES_SHORE = 'action-requires-shore',
  REPOSITION = 'reposition',
  NO_SCOUTED_POSITION = 'no-scouted-position',
  RETURN_FROM_FISHING = 'return-from-fishing',
  BOAT_DETAILS = 'boat-details',
  BOAT_IMPROVED = 'boat-improved',
  BOAT_AT_MAX_LEVEL = 'boat-at-max-level',
  // Upgrade refusals that name no item; seen for `човен покращити`.
  FISHER_LEVEL_REQUIRED = 'fisher-level-required',
  UPGRADE_RESOURCES_MISSING = 'upgrade-resources-missing',
  BOAT_LEFT_MARINA = 'boat-left-marina',
  ALREADY_ON_WATER = 'already-on-water',
  GULL_STEAL_FISH = 'gull-steal-fish',
  PUSHED_TO_SHORE = 'pushed-to-shore',

  // WORK
  MINING_STARTED = 'mining-started',
  MINING_PROGRESS = 'mining-progress',
  MINING_RETURNED = 'mining-returned',
  ALREADY_MINING = 'already-mining',
  MINING_NOT_READY = 'mining-not-ready',
  STILL_BUSY_WITH_MINING = 'still-busy-with-mining',
  SHOVEL_IMPROVED = 'shovel-improved',
  GATHERING_STARTED = 'gathering-started',
  GATHERING_RETURNED = 'gathering-returned',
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
  GOODS_UNKNOWN = 'goods-unknown',
  GOODS_NOT_OWNED = 'goods-not-owned',
  GOODS_NOT_ENOUGH = 'goods-not-enough',
  GOODS_BOUGHT = 'goods-bought',
  EQUIPMENT_BOUGHT = 'equipment-bought',

  // CRAFTING
  COOK_MEAL = 'cook-meal',
  COOK_POTION = 'cook-potion',
  MEAL_COOKED = 'meal-cooked',
  POTION_COOKED = 'potion-cooked',

  // PROFILE
  PROFILE = 'profile',
  // The rod's details: 'Lv.9 Легенда (39052/50000xp) | Вудка Посейдона |
  // +30% улов | …'. It shares the profile's level and XP but has no prestige
  // marks.
  ROD_DETAILS = 'rod-details',
  FUR_BALANCE = 'fur-balance',
  BUFFS_SUMMARY = 'buffs-summary',
  BUFFS_DETAILS = 'buffs-details',
  PLAYER_LEVELED_UP = 'player-leveled-up',
  PRESTIGE_BUMP = 'prestige-bump',
  // '🌟⭐ … ПОКРАЩЕНИЙ ПРЕСТИЖ 1! ⭐ | -1★ звичайного престижу | Бонуси: …'
  EXTENDED_PRESTIGE_BUMP = 'extended-prestige-bump',

  // '📊 рівень 13 потребує: …', the goods `!рівень` still needs.
  LEVEL_GOODS = 'level-goods',

  // EXPEDITIONS
  EXPEDITION_LIST = 'expedition-list',
  EXPEDITION_STARTED = 'expedition-started',
  EXPEDITION_IN_PROGRESS = 'expedition-in-progress',
  // Back, with the loot waiting for `експедиція забрати`.
  EXPEDITION_READY = 'expedition-ready',
  // The loot collected, or lost to a full inventory.
  EXPEDITION_LOOT = 'expedition-loot',
  EXPEDITION_COOLDOWN = 'expedition-cooldown',
  EXPEDITION_NONE = 'expedition-none',
  EXPEDITION_UNKNOWN = 'expedition-unknown',
  EXPEDITION_LEVEL_REQUIRED = 'expedition-level-required',
  EXPEDITION_BUSY = 'expedition-busy',

  // BUILDINGS
  BANK = 'bank',
  // Every '💎' reply to `вклад`: the offer, the deposit, its state, and a
  // withdrawal.
  BANK_DEPOSIT = 'bank-deposit',
  BANK_DEPOSIT_EXISTS = 'bank-deposit-exists',
  BANK_NO_DEPOSIT = 'bank-no-deposit',
  BANK_WITHDRAWAL_COOLDOWN = 'bank-withdrawal-cooldown',
  BANK_ONLY_ASHORE = 'bank-only-ashore',
  HOME = 'home',

  // QUESTS
  DAILY_BONUS = 'daily-bonus',
  DAILY_BONUS_ALREADY_CLAIMED = 'daily-bonus-already-claimed',
  WISH_MADE = 'wish-made',
  WISH_ALREADY_MADE = 'wish-already-made',
  DAILY_QUEST_OPTIONS = 'daily-quest-options',
  DAILY_QUEST_CONFIRMED = 'daily-quest-confirmed',
  DAILY_QUEST_STATUS = 'daily-quest-status',
  DAILY_QUEST_COMPLETED = 'daily-quest-completed',
  DAILY_QUEST_ALREADY_COMPLETED = 'daily-quest-already-completed',
  DAILY_QUEST_CANCELLED = 'daily-quest-cancelled',
  DAILY_QUEST_NOT_ACTIVE = 'daily-quest-not-active',
  WEEKLY_QUEST_INFO = 'weekly-quest-info',
  // '🌟 … виконав свою частку тижневого квесту! !тиждень щоб забрати'
  WEEKLY_QUEST_SHARE_DONE = 'weekly-quest-share-done',
  // '🌍🎁 … забрав нагороду тижневого квесту: +6606💰!'
  WEEKLY_QUEST_REWARD_CLAIMED = 'weekly-quest-reward-claimed',
  BOTTLE_QUEST = 'bottle-quest',
  BOTTLE_QUEST_STATUS = 'bottle-quest-status',
  BOTTLE_QUEST_NEXT_PHASE = 'bottle-quest-next-phase',
  BOTTLE_QUEST_COMPLETED = 'bottle-quest-completed',
  BOTTLE_QUEST_CANCELLED = 'bottle-quest-cancelled',
  CLUE_FOUND = 'clue-found',
  REQURRYING_QUEST_IN = 'requrrying-quest-in',

  // INTERACTIONS
  ROBBERY = 'robbery',
  ROBBERY_BUSTED = 'robbery-busted',
  ROBBERY_NOT_READY = 'robbery-not-ready',
  GUILD = 'guild',
  GUILD_UNKNOWN_COMMAND = 'guild-unknown-command',
  GUILDS_BANK_DEPOSITED = 'guilds-bank-deposited',
  NOT_ENOUGH_MEMBERS_FOR_RAID = 'not-enough-members-for-raid',
  GUILD_RAID_SUMMONED = 'guild-raid-summoned',
  GUILD_RAID_STARTED = 'guild-raid-started',
  GUILD_RAID_BOSS_TOOK_HIT = 'guild-raid-boss-took-hit',
  GUILD_RAID_ATTACK_COOLDOWN = 'guild-raid-attack-cooldown',
  GUILD_RAID_WON = 'guild-raid-won',
  SEA_MONSTER = 'sea monster',
  SEA_MONSTER_TOOK_HIT = 'sea monster-took-hit',
  SEA_MONSTER_DEFEATED = 'sea monster-defeated',
  SEA_MONSTER_FLED = 'sea monster-fled',
  SEA_MONSTER_ATTACK_COOLDOWN = 'sea monster-attack-cooldown',
  SEA_MONSTER_ABSENT = 'sea monster-absent',
  SEA_MONSTER_BLOCKS_RETURN = 'sea monster-blocks-return',

  // OTHERS
  WELCOME = 'welcome',
  ANNOUNCEMENT = 'announcement',
  DAILY_CUP_AUTO_STATUS = 'daily-cup-auto-status',
  DAILY_CUP_MANUAL_STATUS = 'daily-cup-manual-status',
  DAILY_CUP_RESULTS = 'daily-cup-results',
  WEEKLY_CUP_STATUS = 'weekly-cup-status',
  WEEKLY_CUP_RESULTS = 'weekly-cup-results',
  TWO_DAY_EVENT = 'two-day-event',
  TOP_FUR_EARNERS = 'top_fur_earners',
  TOP_XP_EARNERS = 'top_xp_earners',
  INTELLIGENCE_RESULT = 'intelligence-result',
  INTELLIGENCE_NOT_READY = 'intelligence-not-ready',
  ACHIEVEMENTS = 'achievements',
  // '🏆 … 1,000 риб! ТИСЯЧНИК! +10000💰 +2000xp'
  FISH_COUNT_MILESTONE = 'fish-count-milestone',
  // The reply to `досягнення`: the player's achievement tiers.
  ACHIEVEMENTS_LIST = 'achievements-list',
  NEW_SPECIES_CAUGHT = 'new-species-caught',
  // The reply to `акваріум`: the summary, then numbered parts without an addressee.
  AQUARIUM = 'aquarium',
  AQUARIUM_PART = 'aquarium-part',
  GUIDE = 'guide',
  HINT_FROM_STRANGER = 'hint-from-stranger',
  LEARNING = 'learning',
  TITULUS = 'titulus',
  THIS_TITULUS_ALREADY_GONE = 'this-titulus-already-gone',
  SPAM = 'spam',
  WEATHER = 'weather',
  APP_RESTARTING = 'app-restarting',
  APP_RESTARTED = 'app-restarted',
}
