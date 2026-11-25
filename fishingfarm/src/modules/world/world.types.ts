import type { LocationState } from '../../infra/db/repositories/location-state.js';
import type { Commands } from '../../shared/protocol/commands/commands.js';
import type { TwoDayEventName } from '../../shared/protocol/current-buffs.js';
import type { CurrentLocation } from '../../shared/protocol/current-location.js';
import type { ExpeditionId } from '../../shared/protocol/expeditions.js';
import type { GoodsCategory } from '../../shared/protocol/goods-catalog.js';
import type { LocationBuff } from '../../shared/protocol/location-buffs.js';

export { CurrentLocation } from '../../shared/protocol/current-location.js';
export { GoodsCategory } from '../../shared/protocol/goods-catalog.js';

export type PlayerId = string;

// A value with the game message that proved it.
export type Fact<T> = {
  value: T;
  observedAt: Date;
  messageId: string;
};

export enum Occupation {
  Mining = 'mining',
  Gathering = 'gathering',
}

export type OccupationState = {
  kind: Occupation;
  endsAt: Date;
  // The expected end passed without return evidence. Only fresh evidence ends it.
  overdue: boolean;
};

export type BoatState = {
  load: number;
  capacity: number | null;
  isFull: boolean;
};

export type Cooldowns = {
  fishing: Date;
  scout: Date;
  gather: Date;
  dig: Date;
  attack: Date;
  of(command: Commands): Date;
};

export type ScoutCandidate = {
  id: string;
  name: string;
  buffs: LocationBuff[];
  observedAt: Date;
  expiresAt: Date;
};

export type ActiveSpot = LocationState;

export type ProfileFact = {
  level: number;
  prestigeLevel: number;
  // 0 below extended prestige.
  extendedPrestigeLevel: number;
  // The running XP total, which a level-up does not reset: the latest reply's
  // plus every award since. Null when that reply was recorded before XP was
  // read.
  xp: number | null;
};

export type InventoryItem = {
  // The goods catalog's internal name.
  id: string;
  // What the game calls the item, as the market accepts it.
  name: string;
  quantity: number;
  // The catalog's kind of good; null when the catalog has none.
  category: GoodsCategory | null;
  // The extended prestige level that mints it; null for other goods.
  epLevel: number | null;
};

// Room in the inventory, counted in items, not kinds.
export type InventorySpace = {
  used: number;
  total: number;
};

export enum ExpeditionStatus {
  // None out: never launched, collected, or the game said so.
  Idle = 'idle',
  Out = 'out',
  // Back, with the loot waiting for `експедиція забрати`.
  Ready = 'ready',
}

export type ExpeditionState = {
  status: ExpeditionStatus;
  // The one out or back; null when idle or the title is unknown.
  expedition: ExpeditionId | null;
  // When the one out is back: the launch plus its duration, or a status
  // reply's time left, plus a minute. Null unless out.
  endsAt: Date | null;
  // A launch is refused until then: 30 minutes after the latest harvest, or
  // what a cooldown reply said, plus a minute. Null when neither is known.
  cooldownUntil: Date | null;
  // The latest harvest, and whether a full inventory lost its loot.
  collectedAt: Date | null;
  voided: boolean;
  // What the latest harvest brought, by catalog id, while it is still for the
  // level ahead: a level-up or a prestige since empties it. Empty too when it
  // brought nothing, lost it, or named only goods the catalog did not know.
  loot: Readonly<Record<string, number>>;
};

// What `рівень` said a level needs and the player has, goods by catalog id.
export type LevelGoods = {
  level: number;
  need: Readonly<Record<string, number>>;
  have: Readonly<Record<string, number>>;
  // Only while the XP is short; null once the reply leaves it out.
  xp: { have: number; need: number } | null;
  // Parts of the reply naming a good the catalog did not know, as written:
  // '💎Кристал Джунглів: 0/3❌'. The level needs them too.
  unread: readonly string[];
};

export enum FactName {
  Location = 'location',
  Weather = 'weather',
  Buffs = 'buffs',
  Boat = 'boat',
  Profile = 'profile',
  Inventory = 'inventory',
}

export type TwoDayEvent = {
  name: TwoDayEventName;
  endsAt: Date;
};

export enum DailyTask {
  Bonus = 'bonus',
  Wish = 'wish',
  Quest = 'quest',
}

export type DailyQuestOffer = {
  // Taking the offer sends this number.
  number: number;
  title: string;
  // Fur paid when the quest is completed.
  reward: number;
};

export type Dailies = Readonly<{
  // When each task last proved done: its reward, or the game refusing a
  // repeat. The world does not know game days; drills compare these times.
  doneAt: Readonly<Record<DailyTask, Date | null>>;
  // The latest quest offers, newest first. The game posts them without an
  // addressee and each player gets its own, so a drill picks the ones that
  // answered its own ask.
  questOffers: readonly Fact<DailyQuestOffer[]>[];
}>;

export type GuildRaid = {
  // '🗿 Морський Голем (тір 1)'
  boss: string;
  hp: number | null;
  // Announced with the summons; the start broadcast confirms it.
  startsAt: Date;
  started: boolean;
  won: boolean;
  // Won or out of time; null while the fight is ahead or under way.
  endedAt: Date | null;
};

export type SeaBoss = {
  // '🐙 Гігантський Восьминіг АТАКУЄ! HP: 3000 | ...'
  name: string;
  hp: number | null;
  // When it flees if nobody beats it first.
  fleesAt: Date;
  // Beaten, fled, or out of time; null while attacks still land.
  endedAt: Date | null;
};

export enum DepositStatus {
  // No deposit; the game offers one.
  None = 'none',
  Running = 'running',
  // Matured, waiting to be withdrawn.
  Ready = 'ready',
}

export type Deposit = {
  status: DepositStatus;
  // When a running deposit matures, as the game last put it: its time left is
  // shown in whole minutes, so it can mature up to a minute later. Null when
  // the reply did not say.
  maturesAt: Date | null;
};

export type Bank = Readonly<{
  // The latest report of the player's deposit, whoever asked for it.
  deposit: Fact<Deposit> | null;
  // A new deposit is refused until then: two hours after a withdrawal, or as
  // long as the game said. Null without either.
  reopensAt: Date | null;
  // Fur on hand, from `баланс` or a withdrawal.
  balance: Fact<number> | null;
}>;

export type SharedWorld = Readonly<{
  weather: Fact<unknown> | null;
  // The latest event report; its value is null when the end time is unreadable.
  twoDayEvent: Fact<TwoDayEvent | null> | null;
  // The latest guild raid, from its summons; the message ID tells raids apart.
  guildRaid: Fact<GuildRaid> | null;
  // The latest boss announcement; its message ID tells one boss from the next.
  seaBoss: Fact<SeaBoss> | null;
}>;

export type PlayerWorld = Readonly<{
  player: PlayerId;
  // The team's main player, which alone summons guild raids.
  main: boolean;
  now: Date;
  location: Fact<CurrentLocation> | null;
  occupation: OccupationState | null;
  boat: BoatState | null;
  cooldowns: Cooldowns;
  scoutCandidate: ScoutCandidate | null;
  activeSpot: ActiveSpot;
  // The most location cooldown % that still shortens fishing, given every
  // other cooldown buff. 80 with none of them; 0 once they alone reach 1 min.
  locationCooldownCap: number;
  profile: Fact<ProfileFact> | null;
  // Only items the goods catalog knows.
  inventory: Fact<InventoryItem[]> | null;
  // From the same reply as the inventory; null when it did not say.
  inventorySpace: Fact<InventorySpace> | null;
  // What the latest mine or meadow trip brought back.
  haul: Fact<InventoryItem[]> | null;
  // Null until the game has said anything about the player's expeditions.
  expedition: Fact<ExpeditionState> | null;
  // The latest `рівень` reply, whoever asked.
  levelGoods: Fact<LevelGoods> | null;
  // A newer game event changed something the last answer described. The
  // profile is stale after a quest, an achievement or a prestige.
  stale: Readonly<{ buffs: boolean; profile: boolean }>;
  dailies: Dailies;
  bank: Bank;
  shared: SharedWorld;
  observedSince(fact: FactName, since: Date): boolean;
}>;

// Where the player is and what keeps them there, without the rest of the world.
// What the drills panel shows, read without the whole world.
export type PlayerPlace = Pick<
  PlayerWorld,
  'location' | 'occupation' | 'profile'
>;
