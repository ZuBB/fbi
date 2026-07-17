import type { AppDatabase } from '../client.js';
import {
  WEATHER_BUFF_SOURCE,
  WEATHER_BUFF_TYPES,
  WEATHER_CONDITIONS,
  type WeatherBuffs,
  type WeatherBuffType,
  type WeatherCondition,
  type WeatherMeaningState,
} from '../../../shared/protocol/weather.js';

const WARSAW_HOUR = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Europe/Warsaw',
});

const LEGACY_CONDITIONS: Record<string, WeatherCondition> = {
  'Ясно': 'clear',
  'Дощ': 'rain',
  'Хмарно': 'cloudy',
  'Туман': 'fog',
  'Сніг': 'snow',
  'Шторм': 'storm',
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
  typeof value === 'string' && WEATHER_CONDITIONS.includes(value as WeatherCondition);

const normalizeCondition = (raw: Record<string, unknown>): "clear" | "rain" | "cloudy" | "fog" | "snow" | "storm" | undefined => {
  if (isCondition(raw.condition)) return raw.condition;
  const legacyName = raw.weatherBriefly ?? raw.weartherBriefly;
  return typeof legacyName === 'string' ? LEGACY_CONDITIONS[legacyName] : undefined;
};

const normalizeEffects = (value: unknown): WeatherBuffs | null => {
  if (!value || typeof value !== 'object') return null;
  const buffs: WeatherBuffs = {};
  for (const [rawType, buffValue] of Object.entries(value)) {
    const type = rawType === 'rare' ? 'rareness' : rawType;
    if (!WEATHER_BUFF_TYPES.includes(type as WeatherBuffType)) return null;
    if (typeof buffValue !== 'number' || !Number.isFinite(buffValue)) return null;
    buffs[type as WeatherBuffType] = buffValue;
  }
  return buffs;
};

const normalizeState = (timestamp: string, state: unknown): Observation | null => {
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
    return this.db.$client.transaction((): boolean => this.insertObservation(observation))();
  }

  rebuildFromStates(): void {
    const rows = this.db.$client.query<{ changed_at: string; state: string }, []>(`
      SELECT changed_at, state FROM states
      WHERE object_type = 'weather'
      ORDER BY changed_at
    `).all();
    const observations = new Map<string, Observation>();
    for (const row of rows) {
      try {
        const observation = normalizeState(row.changed_at, JSON.parse(row.state));
        if (observation && !observations.has(observation.interval)) {
          observations.set(observation.interval, observation);
        }
      } catch {
        // Malformed legacy states remain stored but cannot contribute to weather statistics.
      }
    }

    this.db.$client.transaction((): void => {
      this.db.$client.run('DELETE FROM weather_history');
      this.db.$client.run('DELETE FROM weather_condition_stats');
      this.db.$client.run('DELETE FROM weather_buff_stats');
      this.db.$client.query(`DELETE FROM current_buffs WHERE buff_source = ?1`).run(WEATHER_BUFF_SOURCE);
      for (const observation of observations.values()) this.insertObservation(observation);
    })();
  }

  findConditionStats(): WeatherConditionStat[] {
    return this.db.$client.query<WeatherConditionStat, []>(`
      SELECT hour, condition, occurred,
        occurred * 100.0 / SUM(occurred) OVER (PARTITION BY hour) AS occurredPercentage,
        blanks,
        blanks * 100.0 / occurred AS blankPercentage
      FROM weather_condition_stats ORDER BY hour, condition
    `).all();
  }

  findBuffStats(): WeatherBuffStat[] {
    return this.db.$client.query<WeatherBuffStat, []>(`
      SELECT hour, buff_type AS buffType, occurred, blanks,
        CASE WHEN occurred = 0 THEN NULL ELSE buff_value_sum * 1.0 / occurred END AS avgBuffValue,
        min_buff_value AS minBuffValue, max_buff_value AS maxBuffValue
      FROM weather_buff_stats ORDER BY hour, buff_type
    `).all();
  }

  private insertObservation(observation: Observation): boolean {
    const isBlank = Object.keys(observation.buffs).length === 0;
    const result = this.db.$client.query(`
      INSERT OR IGNORE INTO weather_history (interval, details, is_blank) VALUES (?1, ?2, ?3)
    `).run(
      observation.interval,
      JSON.stringify({ condition: observation.condition, buffs: observation.buffs }),
      Number(isBlank),
    );
    if (result.changes === 0) return false;

    const hour = Number(WARSAW_HOUR.format(new Date(observation.interval)));
    this.db.$client.query(`
      INSERT INTO weather_condition_stats (hour, condition, occurred, blanks)
      VALUES (?1, ?2, 1, ?3)
      ON CONFLICT (hour, condition) DO UPDATE SET
        occurred = occurred + 1,
        blanks = blanks + excluded.blanks
    `).run(hour, observation.condition, Number(isBlank));

    for (const type of WEATHER_BUFF_TYPES) {
      const value = observation.buffs[type];
      if (value === undefined) {
        this.db.$client.query(`
          INSERT INTO weather_buff_stats (hour, buff_type, occurred, blanks)
          VALUES (?1, ?2, 0, 1)
          ON CONFLICT (hour, buff_type) DO UPDATE SET blanks = blanks + 1
        `).run(hour, type);
      } else {
        this.db.$client.query(`
          INSERT INTO weather_buff_stats
            (hour, buff_type, occurred, blanks, buff_value_sum, min_buff_value, max_buff_value)
          VALUES (?1, ?2, 1, 0, ?3, ?3, ?3)
          ON CONFLICT (hour, buff_type) DO UPDATE SET
            occurred = occurred + 1,
            buff_value_sum = buff_value_sum + excluded.buff_value_sum,
            min_buff_value = CASE WHEN min_buff_value IS NULL THEN excluded.min_buff_value
              ELSE MIN(min_buff_value, excluded.min_buff_value) END,
            max_buff_value = CASE WHEN max_buff_value IS NULL THEN excluded.max_buff_value
              ELSE MAX(max_buff_value, excluded.max_buff_value) END
        `).run(hour, type, value);
      }
    }

    this.syncCurrent(observation.buffs);
    return true;
  }

  private wasPreviouslyStored(interval: string): boolean {
    const nextInterval = new Date(Date.parse(interval) + 60 * 60 * 1000).toISOString();
    return this.db.$client.query<{ found: number }, [string, string]>(`
      SELECT 1 AS found FROM states
      WHERE object_type = 'weather' AND changed_at >= ?1 AND changed_at < ?2
      LIMIT 1
    `).get(interval, nextInterval) !== null;
  }

  private syncCurrent(buffs: WeatherBuffs): void {
    this.db.$client.query(`UPDATE current_buffs SET buff_value = 0 WHERE buff_source = ?1`)
      .run(WEATHER_BUFF_SOURCE);
    const upsert = this.db.$client.prepare(`
      INSERT INTO current_buffs (buff_source, buff_type, buff_value) VALUES (?1, ?2, ?3)
      ON CONFLICT (buff_source, buff_type) DO UPDATE SET buff_value = excluded.buff_value
    `);
    for (const type of WEATHER_BUFF_TYPES) upsert.run(WEATHER_BUFF_SOURCE, type, buffs[type] ?? 0);
  }

}
