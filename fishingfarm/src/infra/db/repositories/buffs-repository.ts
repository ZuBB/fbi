import type { AppDatabase } from '../client.js';
import type { BuffHistoryRow, CurrentBuffRow } from '../schema.js';
import { LOCATION_BUFF_SOURCE, type LocationBuff } from '../../../shared/protocol/location-buffs.js';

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
      SELECT id, buff_source, buff_type, buff_value
      FROM current_buffs WHERE buff_source = ?1 ORDER BY id
    `).all(source);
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
    const buffs = rows.map((row) => ({ type: row.buff_type as LocationBuff['type'], value: row.buff_value }));
    if (rows.some((row) => row.ended_at !== null)) {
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

  confirmArrival(spotName: string, buffs: LocationBuff[], arrivedAt: string) {
    const transaction = this.db.$client.transaction(() => {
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

  endLocation(endedAt: string) {
    const transaction = this.db.$client.transaction(() => {
      this.db.$client.query(`UPDATE buff_history SET ended_at = ?1 WHERE ended_at IS NULL`).run(endedAt);
      this.resetCurrent();
    });
    transaction();
  }

  private expireLocation(arrivedAt: string, expiresAt: string) {
    const transaction = this.db.$client.transaction(() => {
      this.db.$client.query(`
        UPDATE buff_history SET ended_at = ?1 WHERE arrived_at = ?2 AND ended_at IS NULL
      `).run(expiresAt, arrivedAt);
      this.resetCurrent();
    });
    transaction();
  }

  private resetCurrent() {
    this.db.$client.query(`UPDATE current_buffs SET buff_value = 0 WHERE buff_source = ?1`)
      .run(LOCATION_BUFF_SOURCE);
  }

  private syncCurrent(buffs: LocationBuff[]) {
    this.resetCurrent();
    const update = this.db.$client.prepare(`
      INSERT INTO current_buffs (buff_source, buff_type, buff_value) VALUES (?1, ?2, ?3)
      ON CONFLICT (buff_source, buff_type) DO UPDATE SET buff_value = excluded.buff_value
    `);
    for (const buff of buffs) update.run(LOCATION_BUFF_SOURCE, buff.type, buff.value);
  }
}
