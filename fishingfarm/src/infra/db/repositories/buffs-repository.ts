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
import type { AppDatabase } from '../client.js';
import type { CurrentBuffRow } from '../schema.js';
import {
  buffsProjection,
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

const DEFAULT_LOCATION_BUFF_PERCENT = 30;
const LOCATION_VALUE = 'location';
const CONSUMABLE_SOURCE_PREFIX = 'consumable:';
const BOAT_VALUE = 'boat';
const PERCENT_VALUE = 'percent';
const COOLDOWN_VALUE = 'cooldown';
const NONE_VALUE = 'none';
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
);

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
    if (effect.source === BOAT_VALUE) return [];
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

  findCurrent(source: string = LOCATION_BUFF_SOURCE): CurrentBuffRow[] {
    return this.db
      .select()
      .from(currentBuffs)
      .where(eq(currentBuffs.buff_source, source))
      .orderBy(asc(currentBuffs.buff_source), asc(currentBuffs.buff_type))
      .all();
  }

  findAllCurrent(now = new Date()): CurrentBuffRow[] {
    this.getLocationState(now);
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

  findPlayerProjection(): PlayerBuffProjectionRow[] {
    return this.db
      .select()
      .from(currentBuffs)
      .where(PLAYER_PROJECTION_CONDITION)
      .orderBy(asc(currentBuffs.buff_source), asc(currentBuffs.buff_type))
      .all();
  }

  replacePlayerProjection(
    effects: ParsedBuffEffect[],
    nowMs = Date.now(),
  ): void {
    this.db.transaction((tx): void => {
      tx.delete(currentBuffs).where(PLAYER_PROJECTION_CONDITION).run();
      for (const row of buildPlayerBuffProjection(effects, nowMs)) {
        tx.insert(currentBuffs).values(row).run();
      }
    });
  }

  replaceSourceProjection(
    source: string,
    effects: ParsedBuffEffect[],
    nowMs = Date.now(),
  ): void {
    const prefix = playerBuffSource(source);
    this.db.transaction((tx): void => {
      tx.delete(currentBuffs)
        .where(
          or(
            eq(currentBuffs.buff_source, prefix),
            like(currentBuffs.buff_source, `${prefix}:stack-%`),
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
            buff_source: `${prefix}${suffix}`,
            buff_type: row.type,
            buff_operation: PERCENT_VALUE,
            buff_value: row.value,
          })
          .run();
      }
    });
  }

  recordConsumableApplication(state: SourceBuffsState): void {
    recordConsumableApplication(this.db, state);
  }

  replaceTwoDayEventProjection(activeCalm: boolean): void {
    this.db.transaction((tx): void => {
      tx.delete(currentBuffs)
        .where(eq(currentBuffs.buff_source, TWO_DAY_EVENT_BUFF_SOURCE))
        .run();
      if (activeCalm) {
        tx.insert(currentBuffs)
          .values({
            buff_source: TWO_DAY_EVENT_BUFF_SOURCE,
            buff_type: COOLDOWN_VALUE,
            buff_operation: PERCENT_VALUE,
            buff_value: DEFAULT_LOCATION_BUFF_PERCENT,
          })
          .run();
      }
    });
  }

  getLocationState(now = new Date()): LocationState {
    this.reconcileLocationHistory(now.toISOString());
    const latest = this.db
      .select()
      .from(scoutedSpotsHistory)
      .where(
        inArray(scoutedSpotsHistory.status, [
          ACTIVE_VALUE,
          EXPIRED_VALUE,
          LEFT_VALUE,
        ]),
      )
      .orderBy(
        desc(scoutedSpotsHistory.started_at),
        desc(scoutedSpotsHistory.id),
      )
      .limit(1)
      .get();
    if (!latest) return { kind: NONE_VALUE, buffs: [] };

    const buffs = parseLocationBuffs(latest.buffs);
    if (latest.status === LEFT_VALUE) {
      this.resetCurrent();
      return { kind: LEFT_VALUE, startedAt: latest.started_at, buffs };
    }
    if (latest.status === EXPIRED_VALUE) {
      this.resetCurrent();
      return { kind: EXPIRED_VALUE, startedAt: latest.started_at, buffs };
    }

    this.syncCurrent(buffs);
    return {
      kind: ACTIVE_VALUE,
      startedAt: latest.started_at,
      buffs,
    };
  }

  recordScoutCandidate(
    spotName: string,
    buffs: LocationBuff[],
    scoutedAt: string,
  ): void {
    this.db.transaction((tx): void => {
      this.reconcileLocationHistory(scoutedAt, tx);
      tx.insert(scoutedSpotsHistory)
        .values({
          spot_name: spotName,
          buffs: JSON.stringify(buffs),
          started_at: scoutedAt,
          status: SCOUTED_VALUE,
        })
        .run();
    });
  }

  ignoreScoutCandidate(scoutedAt: string): void {
    this.db
      .update(scoutedSpotsHistory)
      .set({ status: IGNORED_VALUE })
      .where(
        and(
          eq(scoutedSpotsHistory.started_at, scoutedAt),
          eq(scoutedSpotsHistory.status, SCOUTED_VALUE),
        ),
      )
      .run();
  }

  confirmArrival(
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
            eq(scoutedSpotsHistory.spot_name, spotName),
            eq(scoutedSpotsHistory.status, SCOUTED_VALUE),
          ),
        )
        .orderBy(desc(scoutedSpotsHistory.started_at))
        .limit(1)
        .get();
      tx.update(scoutedSpotsHistory)
        .set({ status: LEFT_VALUE })
        .where(eq(scoutedSpotsHistory.status, ACTIVE_VALUE))
        .run();
      this.syncCurrent(buffs, tx);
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
            spot_name: spotName,
            buffs: JSON.stringify(buffs),
            started_at: arrivedAt,
            status: ACTIVE_VALUE,
          })
          .run();
      }
    });
  }

  endLocation(leftAt: string): void {
    this.db.transaction((tx): void => {
      this.reconcileLocationHistory(leftAt, tx);
      tx.update(scoutedSpotsHistory)
        .set({ status: LEFT_VALUE })
        .where(eq(scoutedSpotsHistory.status, ACTIVE_VALUE))
        .run();
      this.resetCurrent(tx);
    });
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

  private resetCurrent(db: DbExecutor = this.db): void {
    db.delete(currentBuffs)
      .where(eq(currentBuffs.buff_source, LOCATION_BUFF_SOURCE))
      .run();
  }

  private syncCurrent(buffs: LocationBuff[], db: DbExecutor = this.db): void {
    this.resetCurrent(db);
    for (const buff of buffs.filter((candidate) => candidate.value !== 0))
      db.insert(currentBuffs)
        .values({
          buff_source: LOCATION_BUFF_SOURCE,
          buff_type: buff.type,
          buff_operation: PERCENT_VALUE,
          buff_value: buff.value,
        })
        .onConflictDoUpdate({
          target: [currentBuffs.buff_source, currentBuffs.buff_type],
          set: { buff_value: buff.value },
        })
        .run();
  }
}
