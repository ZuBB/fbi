// oxlint-disable max-lines -- projections and lifecycle transitions share transactions
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  like,
  lte,
  or,
} from 'drizzle-orm';

import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../../shared/constants/time.js';
import {
  TWO_DAY_EVENT_BUFF_SOURCE,
  playerBuffSource,
  type BuffEffectType,
  type ParsedBuffEffect,
  type SourceBuffsState,
} from '../../../shared/protocol/current-buffs.js';
import {
  LOCATION_BUFF_SOURCE,
  LOCATION_DURATION_HOURS,
  SCOUT_CANDIDATE_TTL_MINUTES,
  type LocationBuff,
} from '../../../shared/protocol/location-buffs.js';
import { SHARED_BUFFS_PLAYER } from '../buffs-projection-view.js';
import type { AppDatabase } from '../client.js';
import type { CurrentBuffRow } from '../schema.js';
import {
  buffsProjection,
  cookedConsumablesHistory,
  currentBuffs,
  scoutedSpotsHistory,
} from '../schema.js';
import { recordConsumableApplication } from './consumable-history-repository.js';
import type { LocationState } from './location-state.js';

export type { LocationState } from './location-state.js';

type DbTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];
type DbExecutor = AppDatabase | DbTransaction;

export type PlayerBuffProjectionRow = Pick<
  CurrentBuffRow,
  'buff_source' | 'buff_type' | 'buff_operation' | 'buff_value'
>;
type ProjectionRow = Pick<
  typeof buffsProjection.$inferSelect,
  'buff_source' | 'buff_type' | 'buff_operation' | 'buff_value'
>;

const LOCATION_VALUE = 'location';
const CONSUMABLE_SOURCE_PREFIX = 'consumable:';
const LEGACY_MEAL_SOURCE_PATTERN = 'recipes:meal:%';
const LEGACY_POTION_SOURCE_PATTERN = 'recipes:potion:%';
const BOAT_VALUE = 'boat';
const PERCENT_VALUE = 'percent';
const COOLDOWN_VALUE = 'cooldown';
const NONE_VALUE = 'none';
// Cooked consumable rows carry their history id in the projected source.
const APPLICATION_SOURCE_PATTERN = /:application-(\d+):/u;
const SCOUTED_VALUE = 'scouted';
const IGNORED_VALUE = 'ignored';
const EXPIRED_VALUE = 'expired';
const ACTIVE_VALUE = 'active';
const LEFT_VALUE = 'left';
const LOCATION_BUFF_TYPES = new Set<LocationBuff['type']>([
  'rareness',
  'cooldown',
  'money',
]);
const LOCATION_DURATION_MS =
  LOCATION_DURATION_HOURS *
  SECONDS_PER_MINUTE *
  SECONDS_PER_MINUTE *
  MILLISECONDS_PER_SECOND;
const SCOUT_CANDIDATE_TTL_MS =
  SCOUT_CANDIDATE_TTL_MINUTES * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND;

const PLAYER_PROJECTION_CONDITION = or(
  like(currentBuffs.buff_source, 'equipment:%'),
  like(currentBuffs.buff_source, 'pet:%'),
  like(currentBuffs.buff_source, 'profile:%'),
  like(currentBuffs.buff_source, 'tool:%'),
  like(currentBuffs.buff_source, 'unknown:%'),
  eq(currentBuffs.buff_source, 'house'),
  // The summary lists the boat only while the player is on the water.
  eq(currentBuffs.buff_source, BOAT_VALUE),
);

const appliesTo = (playerId: string): ReturnType<typeof or> =>
  or(eq(buffsProjection.player, playerId), isNull(buffsProjection.player));

const parseLocationBuffs = (serialized: string): LocationBuff[] => {
  try {
    const parsed = JSON.parse(serialized) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is LocationBuff => {
      if (typeof value !== 'object' || value === null) return false;
      const candidate = value as Partial<LocationBuff>;
      return (
        LOCATION_BUFF_TYPES.has(candidate.type as LocationBuff['type']) &&
        typeof candidate.value === 'number' &&
        Number.isFinite(candidate.value)
      );
    });
  } catch {
    return [];
  }
};

export const buildPlayerBuffProjection = (
  effects: ParsedBuffEffect[],
  nowMs = Date.now(),
): PlayerBuffProjectionRow[] =>
  effects.flatMap((effect): PlayerBuffProjectionRow[] => {
    if (effect.source === LOCATION_VALUE) return [];
    if (effect.source.startsWith(CONSUMABLE_SOURCE_PREFIX)) return [];
    if (effect.validTill && Date.parse(effect.validTill) <= nowMs) return [];
    const count = effect.stackCount > 1 ? effect.stackCount : 1;
    const value = count > 1 ? effect.perStackValue : effect.value;
    if (value === 0) return [];
    const source = playerBuffSource(effect.source);
    return Array.from(
      { length: count },
      (_, index): PlayerBuffProjectionRow => ({
        buff_source: `${source}${count > 1 ? `:stack-${index + 1}` : ''}`,
        buff_type: effect.type,
        buff_operation: PERCENT_VALUE,
        buff_value: value,
      }),
    );
  });

export class BuffsRepository {
  constructor(private readonly db: AppDatabase) {}

  findCurrent(
    source: string = LOCATION_BUFF_SOURCE,
    now = new Date(),
    playerId?: string,
  ): ProjectionRow[] {
    return this.db
      .select({
        buff_source: buffsProjection.buff_source,
        buff_type: buffsProjection.buff_type,
        buff_operation: buffsProjection.buff_operation,
        buff_value: buffsProjection.buff_value,
      })
      .from(buffsProjection)
      .where(
        and(
          eq(buffsProjection.buff_source, source),
          playerId === undefined ? undefined : appliesTo(playerId),
          gt(buffsProjection.buff_value, 0),
          or(
            isNull(buffsProjection.expires_at),
            gt(buffsProjection.expires_at, now.toISOString()),
          ),
        ),
      )
      .orderBy(asc(buffsProjection.buff_source), asc(buffsProjection.buff_type))
      .all();
  }

  // A player's own buffs plus the ones that apply to everyone.
  findAllCurrent(playerId: string, now = new Date()): ProjectionRow[] {
    return this.db
      .select({
        buff_source: buffsProjection.buff_source,
        buff_type: buffsProjection.buff_type,
        buff_operation: buffsProjection.buff_operation,
        buff_value: buffsProjection.buff_value,
      })
      .from(buffsProjection)
      .where(
        and(
          appliesTo(playerId),
          gt(buffsProjection.buff_value, 0),
          or(
            isNull(buffsProjection.expires_at),
            gt(buffsProjection.expires_at, now.toISOString()),
          ),
        ),
      )
      .orderBy(asc(buffsProjection.buff_source), asc(buffsProjection.buff_type))
      .all();
  }

  // The current buffs that had already begun at `startedBy`. The game fixes a
  // fishing cooldown at the catch that starts it, so a spot moved to or a
  // consumable taken later only shortens the next one.
  findAllCurrentStartedBy(
    playerId: string,
    startedBy: Date,
    now = new Date(),
  ): ProjectionRow[] {
    const cutoff = startedBy.toISOString();
    const spot = this.getLocationState(playerId, now);
    const laterSpot = spot.kind !== NONE_VALUE && spot.startedAt > cutoff;
    const laterApplications = new Set(
      this.db
        .select({ id: cookedConsumablesHistory.id })
        .from(cookedConsumablesHistory)
        .where(
          and(
            eq(cookedConsumablesHistory.player, playerId),
            gt(cookedConsumablesHistory.started_at, cutoff),
          ),
        )
        .all()
        .map((row): number => row.id),
    );

    return this.findAllCurrent(playerId, now).filter((row): boolean => {
      if (row.buff_source === LOCATION_BUFF_SOURCE) return !laterSpot;
      const application = row.buff_source.match(APPLICATION_SOURCE_PATTERN);
      return !application || !laterApplications.has(Number(application[1]));
    });
  }

  findPlayerProjection(playerId: string): PlayerBuffProjectionRow[] {
    return this.db
      .select({
        buff_source: currentBuffs.buff_source,
        buff_type: currentBuffs.buff_type,
        buff_operation: currentBuffs.buff_operation,
        buff_value: currentBuffs.buff_value,
      })
      .from(currentBuffs)
      .where(
        and(eq(currentBuffs.player, playerId), PLAYER_PROJECTION_CONDITION),
      )
      .orderBy(asc(currentBuffs.buff_source), asc(currentBuffs.buff_type))
      .all();
  }

  replacePlayerProjection(
    playerId: string,
    effects: ParsedBuffEffect[],
    nowMs = Date.now(),
  ): void {
    this.db.transaction((tx): void => {
      tx.delete(currentBuffs)
        .where(
          and(eq(currentBuffs.player, playerId), PLAYER_PROJECTION_CONDITION),
        )
        .run();
      for (const row of buildPlayerBuffProjection(effects, nowMs)) {
        tx.insert(currentBuffs)
          .values({ ...row, player: playerId })
          .run();
      }
    });
  }

  deleteLegacyConsumableSnapshots(): void {
    this.db
      .delete(currentBuffs)
      .where(
        or(
          like(currentBuffs.buff_source, LEGACY_MEAL_SOURCE_PATTERN),
          like(currentBuffs.buff_source, LEGACY_POTION_SOURCE_PATTERN),
        ),
      )
      .run();
  }

  replaceSourceProjection(
    playerId: string,
    source: string,
    effects: ParsedBuffEffect[],
    nowMs = Date.now(),
  ): void {
    const prefix = playerBuffSource(source);
    this.db.transaction((tx): void => {
      tx.delete(currentBuffs)
        .where(
          and(
            eq(currentBuffs.player, playerId),
            or(
              eq(currentBuffs.buff_source, prefix),
              like(currentBuffs.buff_source, `${prefix}:stack-%`),
            ),
          ),
        )
        .run();
      const rows = effects.flatMap(
        (effect): { type: BuffEffectType; value: number }[] => {
          if (effect.validTill && Date.parse(effect.validTill) <= nowMs)
            return [];
          const count = effect.stackCount > 1 ? effect.stackCount : 1;
          const value = count > 1 ? effect.perStackValue : effect.value;
          if (value === 0) return [];
          return Array.from(
            { length: count },
            (): { type: BuffEffectType; value: number } => ({
              type: effect.type,
              value,
            }),
          );
        },
      );
      const totals = new Map<string, number>();
      for (const row of rows)
        totals.set(row.type, (totals.get(row.type) ?? 0) + 1);
      const indexes = new Map<string, number>();
      for (const row of rows) {
        const index = (indexes.get(row.type) ?? 0) + 1;
        indexes.set(row.type, index);
        const suffix = (totals.get(row.type) ?? 0) > 1 ? `:stack-${index}` : '';
        tx.insert(currentBuffs)
          .values({
            player: playerId,
            buff_source: `${prefix}${suffix}`,
            buff_type: row.type,
            buff_operation: PERCENT_VALUE,
            buff_value: row.value,
          })
          .run();
      }
    });
  }

  recordConsumableApplication(playerId: string, state: SourceBuffsState): void {
    recordConsumableApplication(this.db, playerId, state);
  }

  // The event is channel-wide, so it is stored once for every player.
  replaceTwoDayEventProjection(cooldownPercent: number | null): void {
    this.db.transaction((tx): void => {
      tx.delete(currentBuffs)
        .where(eq(currentBuffs.buff_source, TWO_DAY_EVENT_BUFF_SOURCE))
        .run();
      if (cooldownPercent !== null) {
        tx.insert(currentBuffs)
          .values({
            player: SHARED_BUFFS_PLAYER,
            buff_source: TWO_DAY_EVENT_BUFF_SOURCE,
            buff_type: COOLDOWN_VALUE,
            buff_operation: PERCENT_VALUE,
            buff_value: cooldownPercent,
          })
          .run();
      }
    });
  }

  getLocationState(playerId: string, now = new Date()): LocationState {
    const latest = this.db
      .select()
      .from(scoutedSpotsHistory)
      .where(
        and(
          eq(scoutedSpotsHistory.player, playerId),
          inArray(scoutedSpotsHistory.status, [
            ACTIVE_VALUE,
            EXPIRED_VALUE,
            LEFT_VALUE,
          ]),
        ),
      )
      .orderBy(
        desc(scoutedSpotsHistory.started_at),
        desc(scoutedSpotsHistory.id),
      )
      .limit(1)
      .get();
    if (!latest) return { kind: NONE_VALUE, buffs: [] };

    const buffs = parseLocationBuffs(latest.buffs);
    if (latest.status === LEFT_VALUE)
      return { kind: LEFT_VALUE, startedAt: latest.started_at, buffs };
    if (
      latest.status === EXPIRED_VALUE ||
      Date.parse(latest.started_at) + LOCATION_DURATION_MS <= now.getTime()
    )
      return { kind: EXPIRED_VALUE, startedAt: latest.started_at, buffs };

    return {
      kind: ACTIVE_VALUE,
      startedAt: latest.started_at,
      buffs,
    };
  }

  // A scout result can only be used by the player who scouted.
  recordScoutCandidate(
    playerId: string,
    spotName: string,
    buffs: LocationBuff[],
    scoutedAt: string,
  ): void {
    this.db.transaction((tx): void => {
      this.reconcileLocationHistory(scoutedAt, tx);
      tx.insert(scoutedSpotsHistory)
        .values({
          player: playerId,
          spot_name: spotName,
          buffs: JSON.stringify(buffs),
          started_at: scoutedAt,
          status: SCOUTED_VALUE,
        })
        .run();
    });
  }

  ignoreScoutCandidate(playerId: string, scoutedAt: string): void {
    this.db
      .update(scoutedSpotsHistory)
      .set({ status: IGNORED_VALUE })
      .where(
        and(
          eq(scoutedSpotsHistory.player, playerId),
          eq(scoutedSpotsHistory.started_at, scoutedAt),
          eq(scoutedSpotsHistory.status, SCOUTED_VALUE),
        ),
      )
      .run();
  }

  confirmArrival(
    playerId: string,
    spotName: string,
    buffs: LocationBuff[],
    arrivedAt: string,
  ): void {
    this.db.transaction((tx): void => {
      this.reconcileLocationHistory(arrivedAt, tx);
      const candidate = tx
        .select({ id: scoutedSpotsHistory.id })
        .from(scoutedSpotsHistory)
        .where(
          and(
            eq(scoutedSpotsHistory.player, playerId),
            eq(scoutedSpotsHistory.spot_name, spotName),
            eq(scoutedSpotsHistory.status, SCOUTED_VALUE),
          ),
        )
        .orderBy(desc(scoutedSpotsHistory.started_at))
        .limit(1)
        .get();
      this.leaveActive(playerId, tx);
      if (candidate) {
        tx.update(scoutedSpotsHistory)
          .set({
            buffs: JSON.stringify(buffs),
            started_at: arrivedAt,
            status: ACTIVE_VALUE,
          })
          .where(eq(scoutedSpotsHistory.id, candidate.id))
          .run();
      } else {
        tx.insert(scoutedSpotsHistory)
          .values({
            player: playerId,
            spot_name: spotName,
            buffs: JSON.stringify(buffs),
            started_at: arrivedAt,
            status: ACTIVE_VALUE,
          })
          .run();
      }
    });
  }

  endLocation(playerId: string, leftAt: string): void {
    this.db.transaction((tx): void => {
      this.reconcileLocationHistory(leftAt, tx);
      this.leaveActive(playerId, tx);
    });
  }

  private leaveActive(playerId: string, db: DbExecutor): void {
    db.update(scoutedSpotsHistory)
      .set({ status: LEFT_VALUE })
      .where(
        and(
          eq(scoutedSpotsHistory.player, playerId),
          eq(scoutedSpotsHistory.status, ACTIVE_VALUE),
        ),
      )
      .run();
  }

  private reconcileLocationHistory(
    observedAt: string,
    db: DbExecutor = this.db,
  ): void {
    const observedAtMs = Date.parse(observedAt);
    const scoutCutoff = new Date(
      observedAtMs - SCOUT_CANDIDATE_TTL_MS,
    ).toISOString();
    const activeCutoff = new Date(
      observedAtMs - LOCATION_DURATION_MS,
    ).toISOString();
    db.update(scoutedSpotsHistory)
      .set({ status: IGNORED_VALUE })
      .where(
        and(
          eq(scoutedSpotsHistory.status, SCOUTED_VALUE),
          lte(scoutedSpotsHistory.started_at, scoutCutoff),
        ),
      )
      .run();
    db.update(scoutedSpotsHistory)
      .set({ status: EXPIRED_VALUE })
      .where(
        and(
          eq(scoutedSpotsHistory.status, ACTIVE_VALUE),
          lte(scoutedSpotsHistory.started_at, activeCutoff),
        ),
      )
      .run();
  }
}
