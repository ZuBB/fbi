import { and, asc, eq, gte, lt, sql } from 'drizzle-orm';

import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../../shared/constants/time.js';

const WEATHER_VALUE = 'weather';
const PERCENT_VALUE = 'percent';

import {
  WEATHER_BUFF_SOURCE,
  WEATHER_BUFF_TYPES,
  WEATHER_CONDITIONS,
  type WeatherBuffs,
  type WeatherBuffType,
  type WeatherCondition,
  type WeatherMeaningState,
} from '../../../shared/protocol/weather.js';
import type { AppDatabase } from '../client.js';
import {
  currentBuffs,
  states,
  weatherBuffStats,
  weatherConditionStats,
  weatherHistory,
} from '../schema.js';

const WARSAW_HOUR = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Europe/Warsaw',
});
type DbTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];
type DbExecutor = AppDatabase | DbTransaction;

const LEGACY_CONDITIONS: Record<string, WeatherCondition> = {
  Ясно: 'clear',
  Дощ: 'rain',
  Хмарно: 'cloudy',
  Туман: 'fog',
  Сніг: 'snow',
  Шторм: 'storm',
};

type Observation = {
  interval: string;
  condition: WeatherCondition;
  buffs: WeatherBuffs;
};

export type WeatherConditionStat = {
  hour: number;
  condition: string;
  occurred: number;
  occurredPercentage: number;
  blanks: number;
  blankPercentage: number;
};

export type WeatherBuffStat = {
  hour: number;
  buffType: string;
  occurred: number;
  blanks: number;
  avgBuffValue: number | null;
  minBuffValue: number | null;
  maxBuffValue: number | null;
};

const toInterval = (timestamp: string): string | null => {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return null;
  date.setUTCMinutes(0, 0, 0);
  return date.toISOString();
};

const isCondition = (value: unknown): value is WeatherCondition =>
  typeof value === 'string' &&
  WEATHER_CONDITIONS.includes(value as WeatherCondition);

const normalizeCondition = (
  raw: Record<string, unknown>,
): 'clear' | 'rain' | 'cloudy' | 'fog' | 'snow' | 'storm' | undefined => {
  if (isCondition(raw.condition)) return raw.condition;
  const legacyName = raw.weatherBriefly ?? raw.weartherBriefly;
  return typeof legacyName === 'string'
    ? LEGACY_CONDITIONS[legacyName]
    : undefined;
};

const normalizeEffects = (value: unknown): WeatherBuffs | null => {
  if (!value || typeof value !== 'object') return null;
  const buffs: WeatherBuffs = {};
  for (const [rawType, buffValue] of Object.entries(value)) {
    const type = rawType === 'rare' ? 'rareness' : rawType;
    if (!WEATHER_BUFF_TYPES.includes(type as WeatherBuffType)) return null;
    if (typeof buffValue !== 'number' || !Number.isFinite(buffValue))
      return null;
    buffs[type as WeatherBuffType] = buffValue;
  }
  return buffs;
};

const normalizeState = (
  timestamp: string,
  state: unknown,
): Observation | null => {
  if (!state || typeof state !== 'object') return null;
  const raw = state as Record<string, unknown>;
  const interval = toInterval(timestamp);
  const condition = normalizeCondition(raw);
  const buffs = normalizeEffects(raw.effects);
  if (!interval || !condition || !buffs) return null;
  return { interval, condition, buffs };
};

export class WeatherRepository {
  constructor(private readonly db: AppDatabase) {}

  record(timestamp: string, state: WeatherMeaningState): boolean {
    const observation = normalizeState(timestamp, state);
    if (!observation) return false;
    if (this.wasPreviouslyStored(observation.interval)) return false;
    return this.db.transaction((tx): boolean =>
      this.insertObservation(observation, tx),
    );
  }

  rebuildFromStates(): void {
    const rows = this.db
      .select({ changed_at: states.changed_at, state: states.state })
      .from(states)
      .where(eq(states.object_type, 'weather'))
      .orderBy(asc(states.changed_at))
      .all();
    const observations = new Map<string, Observation>();
    for (const row of rows) {
      try {
        const observation = normalizeState(
          row.changed_at,
          JSON.parse(row.state),
        );
        if (observation && !observations.has(observation.interval)) {
          observations.set(observation.interval, observation);
        }
      } catch {
        // Malformed legacy states remain stored but cannot contribute to weather statistics.
      }
    }

    this.db.transaction((tx): void => {
      tx.delete(weatherHistory).run();
      tx.delete(weatherConditionStats).run();
      tx.delete(weatherBuffStats).run();
      tx.delete(currentBuffs)
        .where(eq(currentBuffs.buff_source, WEATHER_BUFF_SOURCE))
        .run();
      for (const observation of observations.values())
        this.insertObservation(observation, tx);
    });
  }

  findConditionStats(): WeatherConditionStat[] {
    return this.db
      .select({
        hour: weatherConditionStats.hour,
        condition: weatherConditionStats.condition,
        occurred: weatherConditionStats.occurred,
        occurredPercentage: sql<number>`${weatherConditionStats.occurred} * 100.0 /
        sum(${weatherConditionStats.occurred}) over (partition by ${weatherConditionStats.hour})`,
        blanks: weatherConditionStats.blanks,
        blankPercentage: sql<number>`${weatherConditionStats.blanks} * 100.0 /
        ${weatherConditionStats.occurred}`,
      })
      .from(weatherConditionStats)
      .orderBy(
        asc(weatherConditionStats.hour),
        asc(weatherConditionStats.condition),
      )
      .all();
  }

  findBuffStats(): WeatherBuffStat[] {
    return this.db
      .select({
        hour: weatherBuffStats.hour,
        buffType: weatherBuffStats.buff_type,
        occurred: weatherBuffStats.occurred,
        blanks: weatherBuffStats.blanks,
        avgBuffValue: sql<
          number | null
        >`case when ${weatherBuffStats.occurred} = 0 then null
        else ${weatherBuffStats.buff_value_sum} * 1.0 / ${weatherBuffStats.occurred} end`,
        minBuffValue: weatherBuffStats.min_buff_value,
        maxBuffValue: weatherBuffStats.max_buff_value,
      })
      .from(weatherBuffStats)
      .orderBy(asc(weatherBuffStats.hour), asc(weatherBuffStats.buff_type))
      .all();
  }

  private insertObservation(
    observation: Observation,
    db: DbExecutor = this.db,
  ): boolean {
    const isBlank = Object.keys(observation.buffs).length === 0;
    const result = db
      .insert(weatherHistory)
      .values({
        interval: observation.interval,
        details: JSON.stringify({
          condition: observation.condition,
          buffs: observation.buffs,
        }),
        is_blank: isBlank,
      })
      .onConflictDoNothing()
      .run();
    if (result.changes === 0) return false;

    const hour = Number(WARSAW_HOUR.format(new Date(observation.interval)));
    db.insert(weatherConditionStats)
      .values({
        hour,
        condition: observation.condition,
        occurred: 1,
        blanks: Number(isBlank),
      })
      .onConflictDoUpdate({
        target: [weatherConditionStats.hour, weatherConditionStats.condition],
        set: {
          occurred: sql`${weatherConditionStats.occurred} + 1`,
          blanks: sql`${weatherConditionStats.blanks} + excluded.blanks`,
        },
      })
      .run();

    for (const type of WEATHER_BUFF_TYPES) {
      const value = observation.buffs[type];
      if (value === undefined) {
        db.insert(weatherBuffStats)
          .values({
            hour,
            buff_type: type,
            occurred: 0,
            blanks: 1,
          })
          .onConflictDoUpdate({
            target: [weatherBuffStats.hour, weatherBuffStats.buff_type],
            set: { blanks: sql`${weatherBuffStats.blanks} + 1` },
          })
          .run();
      } else {
        db.insert(weatherBuffStats)
          .values({
            hour,
            buff_type: type,
            occurred: 1,
            blanks: 0,
            buff_value_sum: value,
            min_buff_value: value,
            max_buff_value: value,
          })
          .onConflictDoUpdate({
            target: [weatherBuffStats.hour, weatherBuffStats.buff_type],
            set: {
              occurred: sql`${weatherBuffStats.occurred} + 1`,
              buff_value_sum: sql`${weatherBuffStats.buff_value_sum} + excluded.buff_value_sum`,
              min_buff_value: sql`case when ${weatherBuffStats.min_buff_value} is null
              then excluded.min_buff_value
              else min(${weatherBuffStats.min_buff_value}, excluded.min_buff_value) end`,
              max_buff_value: sql`case when ${weatherBuffStats.max_buff_value} is null
              then excluded.max_buff_value
              else max(${weatherBuffStats.max_buff_value}, excluded.max_buff_value) end`,
            },
          })
          .run();
      }
    }

    this.syncCurrent(observation.buffs, db);
    return true;
  }

  private wasPreviouslyStored(interval: string): boolean {
    const nextInterval = new Date(
      Date.parse(interval) +
        SECONDS_PER_MINUTE * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND,
    ).toISOString();
    return (
      this.db
        .select({ found: sql<number>`1` })
        .from(states)
        .where(
          and(
            eq(states.object_type, WEATHER_VALUE),
            gte(states.changed_at, interval),
            lt(states.changed_at, nextInterval),
          ),
        )
        .limit(1)
        .get() !== undefined
    );
  }

  private syncCurrent(buffs: WeatherBuffs, db: DbExecutor = this.db): void {
    db.update(currentBuffs)
      .set({ buff_value: 0 })
      .where(eq(currentBuffs.buff_source, WEATHER_BUFF_SOURCE))
      .run();
    for (const type of WEATHER_BUFF_TYPES)
      db.insert(currentBuffs)
        .values({
          buff_source: WEATHER_BUFF_SOURCE,
          buff_type: type,
          buff_operation: PERCENT_VALUE,
          buff_value: buffs[type] ?? 0,
        })
        .onConflictDoUpdate({
          target: [currentBuffs.buff_source, currentBuffs.buff_type],
          set: { buff_value: buffs[type] ?? 0 },
        })
        .run();
  }
}
