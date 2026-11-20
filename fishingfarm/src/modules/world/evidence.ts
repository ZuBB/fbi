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

export const BUFFS_CHANGED_TYPES = [
  BotsMessageType.REPOSITION,
  BotsMessageType.PRESTIGE_BUMP,
  // A wish can grant a short boost.
  BotsMessageType.WISH_MADE,
  // The summary lists the boat only on the water, so a shore one lacks it.
  BotsMessageType.BOAT_LEFT_MARINA,
  BotsMessageType.BOAT_IMPROVED,
];

// News that changes what the latest profile says.
export const PROFILE_CHANGED_TYPES = [
  BotsMessageType.PLAYER_LEVELED_UP,
  BotsMessageType.PRESTIGE_BUMP,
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
