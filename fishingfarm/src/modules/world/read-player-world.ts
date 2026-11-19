import {
  BuffsRepository,
  GoodsRepository,
  ObservationsRepository,
  PlayersRepository,
  type AppDatabase,
} from '../../infra/db/index.js';
import type { ObservationRow } from '../../infra/db/schema.js';
import { MILLISECONDS_PER_MINUTE } from '../../shared/constants/time.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { isTwoDayEventState } from '../../shared/protocol/current-buffs.js';
import {
  SCOUT_CANDIDATE_TTL_MINUTES,
  type LocationBuff,
} from '../../shared/protocol/location-buffs.js';
import { readBank } from './bank-reader.js';
import { readCooldowns } from './cooldown-reader.js';
import {
  BOAT_EMPTIED_TYPES,
  BUFFS_CHANGED_TYPES,
  CATCH_WITH_LOAD_TYPES,
  DAILY_DONE_TYPES,
  FACT_TYPES,
  HAUL_TYPES,
  SHARED_FACTS,
} from './evidence.js';
import { readExpeditionFacts } from './expedition-reader.js';
import { calculateLocationCooldownCap } from './fishing-cooldown.js';
import { readGuildRaid } from './guild-raid-reader.js';
import { readInventorySpace } from './inventory-space-reader.js';
import {
  readLocation,
  readOccupation,
  toWaterPosition,
} from './location-reader.js';
import { isRecord, parseMeaning, toFact } from './observed-fact.js';
import { readSeaBoss } from './sea-boss-reader.js';
import {
  DailyTask,
  FactName,
  type BoatState,
  type Dailies,
  type DailyQuestOffer,
  type Fact,
  type InventoryItem,
  type PlayerPlace,
  type PlayerWorld,
  type ProfileFact,
  type ScoutCandidate,
  type TwoDayEvent,
} from './world.types.js';

const SCOUT_CANDIDATE_TTL_MS =
  SCOUT_CANDIDATE_TTL_MINUTES * MILLISECONDS_PER_MINUTE;
const BOAT_CAPACITY_KEY = 'boatCapacity';
const BOAT_LOAD_KEY = 'currentBoatLoad';
const LEVEL_KEY = 'level';
const PRESTIGE_LEVEL_KEY = 'prestigeLevel';
const EXTENDED_PRESTIGE_LEVEL_KEY = 'extendedPrestigeLevel';
const XP_KEY = 'xp';
const ITEMS_KEY = 'items';
const INTERNAL_NAME_KEY = 'internalName';
const QUANTITY_KEY = 'quantity';
const OFFERS_KEY = 'offers';
// Players asking at once each get their own offers; a player's stay findable
// until this many newer lists arrive.
const QUEST_OFFER_LISTS = 10;
// '🛳️ @gazdazubb виплив! Галеон (110 риб) | ...'
const MARINA_CAPACITY_PATTERN = /\((\d+) риб\)/u;

const numberField = (value: unknown, key: string): number | null => {
  const field = isRecord(value) ? value[key] : undefined;

  return typeof field === 'number' && Number.isFinite(field) ? field : null;
};

const toQuestOffer = (value: unknown): DailyQuestOffer[] => {
  const number = numberField(value, 'number');
  const reward = numberField(value, 'reward');
  const title = isRecord(value) ? value.title : undefined;

  return number !== null && reward !== null && typeof title === 'string'
    ? [{ number, title, reward }]
    : [];
};

export class WorldReader {
  private readonly observations: ObservationsRepository;
  private readonly buffs: BuffsRepository;
  private readonly goods: GoodsRepository;
  private readonly players: PlayersRepository;

  constructor(db: AppDatabase) {
    this.observations = new ObservationsRepository(db);
    this.buffs = new BuffsRepository(db);
    this.goods = new GoodsRepository(db);
    this.players = new PlayersRepository(db);
  }

  read(playerId: string, now: Date): PlayerWorld {
    const { location, occupation, profile } = this.readPlace(playerId, now);
    const latestRecorded = this.readLatestRecorded(playerId);
    const weather = this.observations.latest(undefined, [
      BotsMessageType.WEATHER,
    ]);

    return Object.freeze({
      player: playerId,
      main: this.players.findById(playerId)?.isMain ?? false,
      now,
      location,
      occupation,
      boat: this.readBoat(playerId),
      cooldowns: readCooldowns({
        buffs: this.buffs,
        now,
        observations: this.observations,
        playerId,
        position: toWaterPosition(location),
      }),
      scoutCandidate: this.readScoutCandidate(playerId),
      activeSpot: this.buffs.getLocationState(playerId, now),
      locationCooldownCap: calculateLocationCooldownCap(
        this.buffs.findAllCurrent(playerId, now),
        toWaterPosition(location),
      ),
      profile,
      inventory: this.readItems(playerId, [BotsMessageType.INVENTORY]),
      inventorySpace: readInventorySpace(this.observations, playerId),
      haul: this.readItems(playerId, HAUL_TYPES),
      ...readExpeditionFacts(this.observations, playerId),
      stale: Object.freeze({
        buffs: this.isNewer(playerId, BUFFS_CHANGED_TYPES, [
          BotsMessageType.BUFFS_SUMMARY,
        ]),
      }),
      dailies: this.readDailies(playerId),
      bank: readBank(this.observations, playerId),
      shared: Object.freeze({
        weather: weather ? toFact(weather, parseMeaning(weather)) : null,
        twoDayEvent: this.readTwoDayEvent(),
        guildRaid: readGuildRaid(this.observations, now),
        seaBoss: readSeaBoss(this.observations, now),
      }),
      observedSince: (fact: FactName, since: Date): boolean =>
        (latestRecorded.get(fact) ?? 0) >= since.getTime(),
    });
  }

  // A few queries instead of the whole world, for views that show only this.
  readPlace(playerId: string, now: Date): PlayerPlace {
    const location = readLocation(this.observations, playerId);

    return Object.freeze({
      location,
      occupation: readOccupation(this.observations, playerId, location, now),
      profile: this.readProfile(playerId),
    });
  }

  private readLatestRecorded(playerId: string): Map<FactName, number> {
    const latest = new Map<FactName, number>();

    for (const fact of Object.values(FactName)) {
      const scope = SHARED_FACTS.has(fact) ? undefined : playerId;
      const row = this.observations.latest(scope, FACT_TYPES[fact]);

      if (row) {
        latest.set(fact, Date.parse(row.recorded_at));
      }
    }

    return latest;
  }

  private readBoat(playerId: string): BoatState | null {
    const loaded = this.observations.latest(playerId, CATCH_WITH_LOAD_TYPES);
    const marina = this.observations.latest(playerId, [
      BotsMessageType.BOAT_LEFT_MARINA,
    ]);
    const emptied = this.observations.latest(playerId, BOAT_EMPTIED_TYPES);
    const latest = [loaded, marina, emptied]
      .filter((row): row is ObservationRow => row !== null)
      .toSorted((left, right): number =>
        right.occurred_at.localeCompare(left.occurred_at),
      )[0];

    if (!latest) {
      return null;
    }

    const loadedMeaning = parseMeaning(loaded);
    const marinaCapacity = Number(
      marina?.text.match(MARINA_CAPACITY_PATTERN)?.[1],
    );
    const capacity =
      numberField(loadedMeaning, BOAT_CAPACITY_KEY) ??
      (Number.isInteger(marinaCapacity) ? marinaCapacity : null);
    const load =
      latest === loaded ? (numberField(loadedMeaning, BOAT_LOAD_KEY) ?? 0) : 0;

    return { load, capacity, isFull: capacity !== null && load >= capacity };
  }

  private readScoutCandidate(playerId: string): ScoutCandidate | null {
    const row = this.observations.latest(playerId, [
      BotsMessageType.INTELLIGENCE_RESULT,
    ]);
    const meaning = parseMeaning(row);

    if (!row || !isRecord(meaning) || typeof meaning.spotName !== 'string') {
      return null;
    }

    const observedAt = new Date(row.occurred_at);

    return {
      id: row.message_id,
      name: meaning.spotName,
      buffs: Array.isArray(meaning.buffs)
        ? (meaning.buffs as LocationBuff[])
        : [],
      observedAt,
      expiresAt: new Date(observedAt.getTime() + SCOUT_CANDIDATE_TTL_MS),
    };
  }

  private readProfile(playerId: string): Fact<ProfileFact> | null {
    const row = this.observations.latest(playerId, [BotsMessageType.PROFILE]);
    const meaning = parseMeaning(row);
    const level = numberField(meaning, LEVEL_KEY);

    if (!row || level === null) {
      return null;
    }

    return toFact(row, {
      level,
      prestigeLevel: numberField(meaning, PRESTIGE_LEVEL_KEY) ?? 0,
      extendedPrestigeLevel:
        numberField(meaning, EXTENDED_PRESTIGE_LEVEL_KEY) ?? 0,
      xp: numberField(meaning, XP_KEY),
    });
  }

  private readDailies(playerId: string): Dailies {
    const doneAt = (task: DailyTask): Date | null => {
      const row = this.observations.latest(playerId, DAILY_DONE_TYPES[task]);

      return row ? new Date(row.occurred_at) : null;
    };
    // Offers used to be posted without an addressee; since 2026-11 the game
    // names the asker, so both the player's own and shared lists count.
    const offers = [playerId, null]
      .flatMap((scope): ObservationRow[] =>
        this.observations.recent(
          scope,
          [BotsMessageType.DAILY_QUEST_OPTIONS],
          QUEST_OFFER_LISTS,
        ),
      )
      .toSorted((left, right): number =>
        right.occurred_at.localeCompare(left.occurred_at),
      );
    const offersOf = (row: ObservationRow): Fact<DailyQuestOffer[]> => {
      const meaning = parseMeaning(row);
      const reported = isRecord(meaning) ? meaning[OFFERS_KEY] : undefined;

      return toFact(
        row,
        Array.isArray(reported) ? reported.flatMap(toQuestOffer) : [],
      );
    };

    return Object.freeze({
      doneAt: Object.freeze({
        [DailyTask.Bonus]: doneAt(DailyTask.Bonus),
        [DailyTask.Wish]: doneAt(DailyTask.Wish),
        [DailyTask.Quest]: doneAt(DailyTask.Quest),
      }),
      questOffers: Object.freeze(offers.map(offersOf)),
    });
  }

  // The event is a channel-wide state, so any player's report counts.
  private readTwoDayEvent(): Fact<TwoDayEvent | null> | null {
    const row = this.observations.latest(undefined, [
      BotsMessageType.TWO_DAY_EVENT,
    ]);
    const meaning = parseMeaning(row);

    if (!row) {
      return null;
    }

    return toFact(
      row,
      isTwoDayEventState(meaning)
        ? { name: meaning.name, endsAt: new Date(meaning.validTill) }
        : null,
    );
  }

  // Reports keep items by internal name; the catalog names them.
  private readItems(
    playerId: string,
    types: BotsMessageType[],
  ): Fact<InventoryItem[]> | null {
    const row = this.observations.latest(playerId, types);
    const meaning = parseMeaning(row);
    const reported = isRecord(meaning) ? meaning[ITEMS_KEY] : undefined;

    if (!row || !Array.isArray(reported)) {
      return null;
    }

    const catalog = this.goods.findCatalogEntries();
    const items = reported.flatMap((item: unknown): InventoryItem[] => {
      const id = isRecord(item) ? item[INTERNAL_NAME_KEY] : undefined;
      const entry = typeof id === 'string' ? catalog.get(id) : undefined;
      const quantity = numberField(item, QUANTITY_KEY);

      // A catalog entry carries the item's name, category and level.
      return typeof id === 'string' && entry && quantity !== null
        ? [{ id, ...entry, quantity }]
        : [];
    });

    return toFact(row, items);
  }

  private isNewer(
    playerId: string,
    changedTypes: BotsMessageType[],
    answerTypes: BotsMessageType[],
  ): boolean {
    const changed = this.observations.latest(playerId, changedTypes);
    const answer = this.observations.latest(playerId, answerTypes);

    return (
      changed !== null && (!answer || changed.occurred_at > answer.occurred_at)
    );
  }
}

export const readPlayerWorld = (
  db: AppDatabase,
  playerId: string,
  now: Date,
): PlayerWorld => new WorldReader(db).read(playerId, now);
