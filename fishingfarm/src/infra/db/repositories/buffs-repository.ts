import { and, asc, desc, eq, gt, isNull, like, or } from 'drizzle-orm';

import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../../shared/constants/time.js';

const LOCATION_DURATION_HOURS = 2;
const DEFAULT_LOCATION_BUFF_PERCENT = 30;

const LOCATION_VALUE = 'location';
const CONSUMABLE_SOURCE_PREFIX = 'consumable:';
const PERCENT_VALUE = 'percent';
const COOLDOWN_VALUE = 'cooldown';
const NONE_VALUE = 'none';
const ENDED_VALUE = 'ended';
const EXPIRED_VALUE = 'expired';
const ACTIVE_VALUE = 'active';

import {
  TWO_DAY_EVENT_BUFF_SOURCE,
  playerBuffSource,
  type BuffEffectType,
  type ParsedBuffEffect,
  type SourceBuffsState,
} from '../../../shared/protocol/current-buffs.js';
import {
  LOCATION_BUFF_SOURCE,
  type LocationBuff,
} from '../../../shared/protocol/location-buffs.js';
import type { AppDatabase } from '../client.js';
import type { CurrentBuffRow } from '../schema.js';
import { currentBuffs, scoutedSpotsHistory } from '../schema.js';
import {
  recordConsumableApplication,
  refreshConsumableProjection,
} from './consumable-history-repository.js';
import type { LocationState } from './location-state.js';

export type { LocationState } from './location-state.js';

const LOCATION_DURATION_MS =
  LOCATION_DURATION_HOURS *
  SECONDS_PER_MINUTE *
  SECONDS_PER_MINUTE *
  MILLISECONDS_PER_SECOND;
type DbTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];
type DbExecutor = AppDatabase | DbTransaction;

export type PlayerBuffProjectionRow = Pick<
  CurrentBuffRow,
  'buff_source' | 'buff_type' | 'buff_operation' | 'buff_value'
>;

const PLAYER_PROJECTION_CONDITION = or(
  like(currentBuffs.buff_source, 'equipment:%'),
  like(currentBuffs.buff_source, 'pet:%'),
  like(currentBuffs.buff_source, 'profile:%'),
  like(currentBuffs.buff_source, 'tool:%'),
  like(currentBuffs.buff_source, 'unknown:%'),
  eq(currentBuffs.buff_source, 'boat'),
  eq(currentBuffs.buff_source, 'house'),
);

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

  findCurrent(source: string = LOCATION_BUFF_SOURCE): CurrentBuffRow[] {
    return this.db
      .select()
      .from(currentBuffs)
      .where(eq(currentBuffs.buff_source, source))
      .orderBy(asc(currentBuffs.buff_source), asc(currentBuffs.buff_type))
      .all();
  }

  findAllCurrent(now = new Date()): CurrentBuffRow[] {
    refreshConsumableProjection(this.db, now.toISOString());
    return this.db
      .select()
      .from(currentBuffs)
      .where(gt(currentBuffs.buff_value, 0))
      .orderBy(asc(currentBuffs.buff_source), asc(currentBuffs.buff_type))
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
    const latest = this.db
      .select({ arrived_at: scoutedSpotsHistory.arrived_at })
      .from(scoutedSpotsHistory)
      .orderBy(
        desc(scoutedSpotsHistory.arrived_at),
        desc(scoutedSpotsHistory.id),
      )
      .limit(1)
      .get();
    if (!latest) return { kind: NONE_VALUE, buffs: [] };

    const rows = this.db
      .select()
      .from(scoutedSpotsHistory)
      .where(eq(scoutedSpotsHistory.arrived_at, latest.arrived_at))
      .orderBy(scoutedSpotsHistory.id)
      .all();
    const buffs = rows.map(
      (row): { type: LocationBuff['type']; value: number } => ({
        type: row.buff_type as LocationBuff['type'],
        value: row.buff_value,
      }),
    );
    if (rows.some((row): boolean => row.ended_at !== null)) {
      this.resetCurrent();
      return { kind: ENDED_VALUE, buffs };
    }

    const expiresAt = new Date(
      Date.parse(latest.arrived_at) + LOCATION_DURATION_MS,
    ).toISOString();
    if (Date.parse(expiresAt) <= now.getTime()) {
      this.expireLocation(latest.arrived_at, expiresAt);
      return {
        kind: EXPIRED_VALUE,
        arrivedAt: latest.arrived_at,
        expiresAt,
        buffs,
      };
    }

    this.syncCurrent(buffs);
    return {
      kind: ACTIVE_VALUE,
      arrivedAt: latest.arrived_at,
      expiresAt,
      buffs,
    };
  }

  confirmArrival(
    spotName: string,
    buffs: LocationBuff[],
    arrivedAt: string,
  ): void {
    this.db.transaction((tx): void => {
      tx.update(scoutedSpotsHistory)
        .set({ ended_at: arrivedAt })
        .where(isNull(scoutedSpotsHistory.ended_at))
        .run();
      this.syncCurrent(buffs, tx);
      for (const buff of buffs)
        tx.insert(scoutedSpotsHistory)
          .values({
            spot_name: spotName,
            buff_type: buff.type,
            buff_value: buff.value,
            arrived_at: arrivedAt,
            ended_at: null,
          })
          .run();
    });
  }

  endLocation(endedAt: string): void {
    this.db.transaction((tx): void => {
      tx.update(scoutedSpotsHistory)
        .set({ ended_at: endedAt })
        .where(isNull(scoutedSpotsHistory.ended_at))
        .run();
      this.resetCurrent(tx);
    });
  }

  private expireLocation(arrivedAt: string, expiresAt: string): void {
    this.db.transaction((tx): void => {
      tx.update(scoutedSpotsHistory)
        .set({ ended_at: expiresAt })
        .where(
          and(
            eq(scoutedSpotsHistory.arrived_at, arrivedAt),
            isNull(scoutedSpotsHistory.ended_at),
          ),
        )
        .run();
      this.resetCurrent(tx);
    });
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
