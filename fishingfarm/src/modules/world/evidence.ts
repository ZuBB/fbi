import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { CurrentLocation } from '../../shared/protocol/current-location.js';
import { DailyTask, FactName, Occupation } from './world.types.js';

// The only messages that prove where a player is.
export const LOCATION_EVIDENCE = new Map<BotsMessageType, CurrentLocation>([
  [BotsMessageType.BOAT_LEFT_MARINA, CurrentLocation.Sea],
  [BotsMessageType.ALREADY_ON_WATER, CurrentLocation.Sea],
  [BotsMessageType.REPOSITION, CurrentLocation.Sea],
  // "Go back to shore first" is only said to players on the water.
  [BotsMessageType.ACTION_REQUIRES_SHORE, CurrentLocation.Sea],
  [BotsMessageType.END_FISHING, CurrentLocation.Shore],
  [BotsMessageType.RETURN_FROM_FISHING, CurrentLocation.Shore],
  [BotsMessageType.PUSHED_TO_SHORE, CurrentLocation.Shore],
  [BotsMessageType.ACTION_REQUIRES_SAILING, CurrentLocation.Shore],
  [BotsMessageType.MINING_RETURNED, CurrentLocation.Shore],
  [BotsMessageType.GATHERING_RETURNED, CurrentLocation.Shore],
  [BotsMessageType.MINING_STARTED, CurrentLocation.Mine],
  [BotsMessageType.STILL_BUSY_WITH_MINING, CurrentLocation.Mine],
  [BotsMessageType.ALREADY_MINING, CurrentLocation.Mine],
  [BotsMessageType.GATHERING_STARTED, CurrentLocation.Meadow],
  [BotsMessageType.STILL_BUSY_WITH_GATHERING, CurrentLocation.Meadow],
  [BotsMessageType.ALREADY_GATHERING, CurrentLocation.Meadow],
]);

export const LOCATION_TYPES = [...LOCATION_EVIDENCE.keys()];

export const OCCUPATION_BY_LOCATION = new Map<CurrentLocation, Occupation>([
  [CurrentLocation.Mine, Occupation.Mining],
  [CurrentLocation.Meadow, Occupation.Gathering],
]);

export const OCCUPATION_EVIDENCE: Record<
  Occupation,
  { started: BotsMessageType; alreadyBusy: BotsMessageType }
> = {
  [Occupation.Mining]: {
    started: BotsMessageType.MINING_STARTED,
    alreadyBusy: BotsMessageType.ALREADY_MINING,
  },
  [Occupation.Gathering]: {
    started: BotsMessageType.GATHERING_STARTED,
    alreadyBusy: BotsMessageType.ALREADY_GATHERING,
  },
};

// Returns from the mine or the meadow list what the trip brought back.
export const HAUL_TYPES = [
  BotsMessageType.MINING_RETURNED,
  BotsMessageType.GATHERING_RETURNED,
];

export const CATCH_WITH_LOAD_TYPES = [
  BotsMessageType.CAUGHT_FISH_REGULAR,
  BotsMessageType.CAUGHT_FISH_RARE,
  BotsMessageType.CAUGHT_FISH_EPIC,
  BotsMessageType.CAUGHT_FISH_LEGENDARY,
];

export const BOAT_EMPTIED_TYPES = [
  BotsMessageType.END_FISHING,
  BotsMessageType.RETURN_FROM_FISHING,
  BotsMessageType.PUSHED_TO_SHORE,
];

// Replies that start the rod cooldown, as the legacy schedule counted them.
export const FISHING_COOLDOWN_TYPES = [
  ...CATCH_WITH_LOAD_TYPES,
  BotsMessageType.CAUGHT_TRASH,
  BotsMessageType.FISH_ESCAPED,
  BotsMessageType.FISHING_MUTE_PENALTY,
  // Read as a plain cooldown start; the x2 is only tracked so far.
  BotsMessageType.FISHING_COOLDOWN_PENALTY,
  BotsMessageType.FISHING_SAFETY,
  BotsMessageType.NEW_SPECIES_CAUGHT,
];

// Messages that name the XP they award: '(+34xp)', '+120xp' or '+3900XP'.
// Offers that only promise XP, such as a bottle quest found, are left out.
export const XP_AWARD_TYPES = [
  ...CATCH_WITH_LOAD_TYPES,
  BotsMessageType.CAUGHT_TRASH,
  // '🧓 … тримай вудку під кутом 45°!', '… секретний вузол!' and '… де клює
  // найкраще!'
  BotsMessageType.HINT_FROM_STRANGER,
  // Bottle quests and stories.
  BotsMessageType.BOTTLE_QUEST_COMPLETED,
  BotsMessageType.DAILY_QUEST_COMPLETED,
  BotsMessageType.FISH_COUNT_MILESTONE,
  // No tier in the logs names XP, but one that does counts.
  BotsMessageType.ACHIEVEMENTS,
  // Tutorial steps.
  BotsMessageType.LEARNING,
];

// What changes the profile after it was read: XP awards, a new level and a
// prestige.
export const PROFILE_PROGRESS_TYPES = [
  ...XP_AWARD_TYPES,
  BotsMessageType.PLAYER_LEVELED_UP,
  BotsMessageType.PRESTIGE_BUMP,
  BotsMessageType.EXTENDED_PRESTIGE_BUMP,
];

// After these the profile is asked again: their XP is missing from the
// message or not known to be complete, or they change the prestige. A sea
// boss or guild raid win counts too, but only for its fighters; see
// readSeaBossWinTakenPart and readGuildRaidWinTakenPart. Each reply's
// reconciliation lists the ones before it, so what pays unseen XP can be told
// apart later.
export const PROFILE_CHECK_TYPES = [
  BotsMessageType.BOTTLE_QUEST_COMPLETED,
  BotsMessageType.DAILY_QUEST_COMPLETED,
  BotsMessageType.WEEKLY_QUEST_SHARE_DONE,
  BotsMessageType.WEEKLY_QUEST_REWARD_CLAIMED,
  BotsMessageType.ACHIEVEMENTS,
  BotsMessageType.FISH_COUNT_MILESTONE,
  // In the logs every profile spanning a daily bonus gained 25-55 XP more
  // than the chat showed.
  BotsMessageType.DAILY_BONUS,
  // Missing police checks in a row is said to cost XP.
  BotsMessageType.POLICE_CHECK_MISSED,
  BotsMessageType.PRESTIGE_BUMP,
  BotsMessageType.EXTENDED_PRESTIGE_BUMP,
  // Not known to pay XP; checked so the replies after them tell. Several
  // unexplained 100 XP gaps in the logs had new aquarium species in them.
  BotsMessageType.WISH_MADE,
  BotsMessageType.NEW_SPECIES_CAUGHT,
];

// Channel results that pay the players they name: the profile of each named
// player is asked again. The guide lists only fur for the cups, so this checks
// that no XP comes with it.
export const PAYOUT_BROADCAST_TYPES = [
  BotsMessageType.DAILY_CUP_RESULTS,
  BotsMessageType.WEEKLY_CUP_RESULTS,
];

export const BUFFS_CHANGED_TYPES = [
  BotsMessageType.REPOSITION,
  BotsMessageType.PRESTIGE_BUMP,
  BotsMessageType.EXTENDED_PRESTIGE_BUMP,
  // A wish can grant a short boost.
  BotsMessageType.WISH_MADE,
  // The summary lists the boat only on the water, so a shore one lacks it.
  BotsMessageType.BOAT_LEFT_MARINA,
  BotsMessageType.BOAT_IMPROVED,
];

export const FACT_TYPES: Record<FactName, readonly BotsMessageType[]> = {
  [FactName.Location]: LOCATION_TYPES,
  [FactName.Weather]: [BotsMessageType.WEATHER],
  [FactName.Buffs]: [BotsMessageType.BUFFS_SUMMARY],
  [FactName.Boat]: [BotsMessageType.BOAT_DETAILS],
  [FactName.Profile]: [BotsMessageType.PROFILE],
  [FactName.Inventory]: [BotsMessageType.INVENTORY],
};

// Weather is a channel broadcast, so any player's observation counts.
export const SHARED_FACTS = new Set<FactName>([FactName.Weather]);

// Messages that end the boss of the latest announcement. The game's
// "зараз немає боса!" to any player counts too: there is one boss for the
// whole channel, and its "beaten" broadcast can be missed.
export const SEA_MONSTER_ENDED_TYPES = [
  BotsMessageType.SEA_MONSTER_DEFEATED,
  BotsMessageType.SEA_MONSTER_FLED,
  BotsMessageType.SEA_MONSTER_ABSENT,
];

// A hit starts the attack cooldown; the game's refusal says what is left.
export const ATTACK_HIT_TYPES = new Set<string>([
  BotsMessageType.GUILD_RAID_BOSS_TOOK_HIT,
  BotsMessageType.SEA_MONSTER_TOOK_HIT,
]);
export const ATTACK_COOLDOWN_TYPES = [
  ...ATTACK_HIT_TYPES,
  BotsMessageType.GUILD_RAID_ATTACK_COOLDOWN,
  BotsMessageType.SEA_MONSTER_ATTACK_COOLDOWN,
];

// Proof that a daily task is done: its reward, or the game refusing a repeat.
export const DAILY_DONE_TYPES: Record<DailyTask, readonly BotsMessageType[]> = {
  [DailyTask.Bonus]: [
    BotsMessageType.DAILY_BONUS,
    BotsMessageType.DAILY_BONUS_ALREADY_CLAIMED,
  ],
  [DailyTask.Wish]: [
    BotsMessageType.WISH_MADE,
    BotsMessageType.WISH_ALREADY_MADE,
  ],
  // A quest taken, in progress, or finished leaves nothing to take.
  [DailyTask.Quest]: [
    BotsMessageType.DAILY_QUEST_CONFIRMED,
    BotsMessageType.DAILY_QUEST_STATUS,
    BotsMessageType.DAILY_QUEST_COMPLETED,
    BotsMessageType.DAILY_QUEST_ALREADY_COMPLETED,
  ],
};
