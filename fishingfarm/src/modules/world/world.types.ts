import type { LocationState } from '../../infra/db/repositories/location-state.js';
import type { Commands } from '../../shared/protocol/commands/commands.js';
import type { TwoDayEventName } from '../../shared/protocol/current-buffs.js';
import type { CurrentLocation } from '../../shared/protocol/current-location.js';
import type { LocationBuff } from '../../shared/protocol/location-buffs.js';

export { CurrentLocation } from '../../shared/protocol/current-location.js';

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
};

export type InventoryItem = {
  // The goods catalog's internal name.
  id: string;
  // What the game calls the item, as the market accepts it.
  name: string;
  quantity: number;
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

export type SharedWorld = Readonly<{
  weather: Fact<unknown> | null;
  // The latest event report; its value is null when the end time is unreadable.
  twoDayEvent: Fact<TwoDayEvent | null> | null;
}>;

export type PlayerWorld = Readonly<{
  player: PlayerId;
  now: Date;
  location: Fact<CurrentLocation> | null;
  occupation: OccupationState | null;
  boat: BoatState | null;
  cooldowns: Cooldowns;
  scoutCandidate: ScoutCandidate | null;
  activeSpot: ActiveSpot;
  profile: Fact<ProfileFact> | null;
  // Only items the goods catalog knows.
  inventory: Fact<InventoryItem[]> | null;
  // What the latest mine or meadow trip brought back.
  haul: Fact<InventoryItem[]> | null;
  // A newer game event changed something the last answer described.
  stale: Readonly<{ buffs: boolean; boat: boolean }>;
  shared: SharedWorld;
  observedSince(fact: FactName, since: Date): boolean;
}>;

// Where the player is and what keeps them there, without the rest of the world.
export type PlayerPlace = Pick<PlayerWorld, 'location' | 'occupation'>;
