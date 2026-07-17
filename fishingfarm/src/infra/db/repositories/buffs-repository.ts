import type { AppDatabase } from '../client.js';
import type { BuffHistoryRow, CurrentBuffRow } from '../schema.js';
import { LOCATION_BUFF_SOURCE, type LocationBuff } from '../../../shared/protocol/location-buffs.js';
import {
  PLAYER_BUFF_SOURCE_PREFIX,
  TWO_DAY_EVENT_BUFF_SOURCE,
  type BuffEffectType,
  type ParsedBuffEffect,
} from '../../../shared/protocol/current-buffs.js';

const LOCATION_DURATION_MS = 2 * 60 * 60 * 1000;

export type LocationState =
  | { kind: 'none'; buffs: LocationBuff[] }
  | { kind: 'ended'; buffs: LocationBuff[] }
  | { kind: 'expired'; arrivedAt: string; expiresAt: string; buffs: LocationBuff[] }
  | { kind: 'active'; arrivedAt: string; expiresAt: string; buffs: LocationBuff[] };

export class BuffsRepository {
  constructor(private readonly db: AppDatabase) {}

  findCurrent(source = LOCATION_BUFF_SOURCE): CurrentBuffRow[] {
    return this.db.$client.query<CurrentBuffRow, [string]>(`
      SELECT *
      FROM current_buffs WHERE buff_source = ?1 ORDER BY id
    `).all(source);
  }

  findAllCurrent(): CurrentBuffRow[] {
    return this.db.$client.query<CurrentBuffRow, []>(`
      SELECT * FROM current_buffs WHERE buff_value > 0 ORDER BY id
    `).all();
  }

  replacePlayerProjection(effects: ParsedBuffEffect[], nowMs = Date.now()): void {
    const transaction = this.db.$client.transaction((): void => {
      this.db.$client.query(`DELETE FROM current_buffs WHERE buff_source LIKE ?1`)
        .run(`${PLAYER_BUFF_SOURCE_PREFIX}%`);
      const insert = this.db.$client.prepare(`
        INSERT INTO current_buffs (buff_source, buff_type, buff_value)
        VALUES (?1, ?2, ?3)
      `);
      for (const effect of effects) {
        if (effect.source === 'location') continue;
        if (effect.validTill && Date.parse(effect.validTill) <= nowMs) continue;
        const count = effect.stackCount > 1 ? effect.stackCount : 1;
        const value = count > 1 ? effect.perStackValue : effect.value;
        for (let stack = 1; stack <= count; stack += 1) {
          const suffix = count > 1 ? `:stack-${stack}` : '';
          insert.run(`${PLAYER_BUFF_SOURCE_PREFIX}${effect.source}${suffix}`, effect.type, value);
        }
      }
    });
    transaction();
  }

  replaceSourceProjection(source: string, effects: ParsedBuffEffect[], nowMs = Date.now()): void {
    const prefix = `${PLAYER_BUFF_SOURCE_PREFIX}${source}`;
    const transaction = this.db.$client.transaction((): void => {
      this.db.$client.query(`DELETE FROM current_buffs WHERE buff_source = ?1 OR buff_source LIKE ?2`)
        .run(prefix, `${prefix}:stack-%`);
      const insert = this.db.$client.prepare(`
        INSERT INTO current_buffs (buff_source, buff_type, buff_value) VALUES (?1, ?2, ?3)
      `);
      const rows = effects.flatMap((effect): { type: BuffEffectType; value: number; }[] => {
        if (effect.validTill && Date.parse(effect.validTill) <= nowMs) return [];
        const count = effect.stackCount > 1 ? effect.stackCount : 1;
        const value = count > 1 ? effect.perStackValue : effect.value;
        return Array.from({ length: count }, (): { type: BuffEffectType; value: number; } => ({ type: effect.type, value }));
      });
      const totals = new Map<string, number>();
      for (const row of rows) totals.set(row.type, (totals.get(row.type) ?? 0) + 1);
      const indexes = new Map<string, number>();
      for (const row of rows) {
        const index = (indexes.get(row.type) ?? 0) + 1;
        indexes.set(row.type, index);
        const suffix = (totals.get(row.type) ?? 0) > 1 ? `:stack-${index}` : '';
        insert.run(`${prefix}${suffix}`, row.type, row.value);
      }
    });
    transaction();
  }

  replaceTwoDayEventProjection(activeCalm: boolean): void {
    const transaction = this.db.$client.transaction((): void => {
      this.db.$client.query(`DELETE FROM current_buffs WHERE buff_source = ?1`)
        .run(TWO_DAY_EVENT_BUFF_SOURCE);
      if (activeCalm) {
        this.db.$client.query(`
          INSERT INTO current_buffs (buff_source, buff_type, buff_value)
          VALUES (?1, 'cooldown', 30)
        `).run(TWO_DAY_EVENT_BUFF_SOURCE);
      }
    });
    transaction();
  }

  getLocationState(now = new Date()): LocationState {
    const latest = this.db.$client.query<{ arrived_at: string }, []>(`
      SELECT arrived_at FROM buff_history ORDER BY arrived_at DESC, id DESC LIMIT 1
    `).get();
    if (!latest) return { kind: 'none', buffs: [] };

    const rows = this.db.$client.query<BuffHistoryRow, [string]>(`
      SELECT id, spot_name, buff_type, buff_value, arrived_at, ended_at
      FROM buff_history WHERE arrived_at = ?1 ORDER BY id
    `).all(latest.arrived_at);
    const buffs = rows.map((row): { type: LocationBuff["type"]; value: number; } => ({ type: row.buff_type as LocationBuff['type'], value: row.buff_value }));
    if (rows.some((row): boolean => row.ended_at !== null)) {
      this.resetCurrent();
      return { kind: 'ended', buffs };
    }

    const expiresAt = new Date(Date.parse(latest.arrived_at) + LOCATION_DURATION_MS).toISOString();
    if (Date.parse(expiresAt) <= now.getTime()) {
      this.expireLocation(latest.arrived_at, expiresAt);
      return { kind: 'expired', arrivedAt: latest.arrived_at, expiresAt, buffs };
    }

    this.syncCurrent(buffs);
    return { kind: 'active', arrivedAt: latest.arrived_at, expiresAt, buffs };
  }

  confirmArrival(spotName: string, buffs: LocationBuff[], arrivedAt: string): void {
    const transaction = this.db.$client.transaction((): void => {
      this.db.$client.query(`UPDATE buff_history SET ended_at = ?1 WHERE ended_at IS NULL`).run(arrivedAt);
      this.syncCurrent(buffs);
      const insert = this.db.$client.prepare(`
        INSERT INTO buff_history (spot_name, buff_type, buff_value, arrived_at, ended_at)
        VALUES (?1, ?2, ?3, ?4, NULL)
      `);
      for (const buff of buffs) insert.run(spotName, buff.type, buff.value, arrivedAt);
    });
    transaction();
  }

  endLocation(endedAt: string): void {
    const transaction = this.db.$client.transaction((): void => {
      this.db.$client.query(`UPDATE buff_history SET ended_at = ?1 WHERE ended_at IS NULL`).run(endedAt);
      this.resetCurrent();
    });
    transaction();
  }

  private expireLocation(arrivedAt: string, expiresAt: string): void {
    const transaction = this.db.$client.transaction((): void => {
      this.db.$client.query(`
        UPDATE buff_history SET ended_at = ?1 WHERE arrived_at = ?2 AND ended_at IS NULL
      `).run(expiresAt, arrivedAt);
      this.resetCurrent();
    });
    transaction();
  }

  private resetCurrent(): void {
    this.db.$client.query(`UPDATE current_buffs SET buff_value = 0 WHERE buff_source = ?1`)
      .run(LOCATION_BUFF_SOURCE);
  }

  private syncCurrent(buffs: LocationBuff[]): void {
    this.resetCurrent();
    const update = this.db.$client.prepare(`
      INSERT INTO current_buffs (buff_source, buff_type, buff_value) VALUES (?1, ?2, ?3)
      ON CONFLICT (buff_source, buff_type) DO UPDATE SET buff_value = excluded.buff_value
    `);
    for (const buff of buffs) update.run(LOCATION_BUFF_SOURCE, buff.type, buff.value);
  }
}
