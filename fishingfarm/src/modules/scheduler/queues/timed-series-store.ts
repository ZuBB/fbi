import type { AppDatabase } from '../../../infra/db/client.js';
import { toIso } from '../scheduler.utils.js';

export class TimedSeriesStore {
  constructor(private readonly db: AppDatabase) {}

  isCancelled(id: string): boolean {
    return this.db.$client.query<{ cancelled_at: string | null }, [string]>(`
      SELECT cancelled_at FROM timed_series_state WHERE series_id = ?1
    `).get(id)?.cancelled_at != null;
  }

  cursor(id: string): number | null {
    const value = this.db.$client.query<{ last_processed_at: string | null }, [string]>(`
      SELECT last_processed_at FROM timed_series_state WHERE series_id = ?1
    `).get(id)?.last_processed_at;
    if (!value) return null;
    const timeMs = Date.parse(value);
    return Number.isFinite(timeMs) ? timeMs : null;
  }

  setCursor(id: string, timeMs: number): void {
    this.db.$client.query<unknown, [string, string]>(`
      INSERT INTO timed_series_state (series_id, last_processed_at, updated_at)
      VALUES (?1, ?2, CURRENT_TIMESTAMP)
      ON CONFLICT(series_id) DO UPDATE SET
        last_processed_at = excluded.last_processed_at, updated_at = CURRENT_TIMESTAMP
    `).run(id, toIso(timeMs));
  }

  resetCursor(id: string): void {
    this.db.$client.query<unknown, [string]>(`
      UPDATE timed_series_state SET last_processed_at = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE series_id = ?1 AND cancelled_at IS NULL
    `).run(id);
  }

  exists(id: string): boolean {
    return this.db.$client.query<{ series_id: string }, [string]>(`
      SELECT series_id FROM timed_series_state WHERE series_id = ?1
      UNION ALL SELECT origin_series_id FROM outgoing_messages
      WHERE origin_series_id = ?1 LIMIT 1
    `).get(id) != null;
  }

  cancel(id: string, nowMs: number): void {
    this.db.$client.transaction((): void => {
      this.db.$client.query<unknown, [string, string]>(`
        INSERT INTO timed_series_state (series_id, cancelled_at, updated_at)
        VALUES (?1, ?2, CURRENT_TIMESTAMP)
        ON CONFLICT(series_id) DO UPDATE SET cancelled_at = excluded.cancelled_at,
          last_processed_at = NULL, updated_at = CURRENT_TIMESTAMP
      `).run(id, toIso(nowMs));
      this.db.$client.query<unknown, [string]>(`
        UPDATE outgoing_messages SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
        WHERE origin_series_id = ?1 AND status = 'pending'
      `).run(id);
    })();
  }

  seriesForOccurrence(occurrenceId: string): string | null {
    return this.db.$client.query<{ origin_series_id: string | null }, [string]>(`
      SELECT origin_series_id FROM outgoing_messages WHERE origin_occurrence_id = ?1 LIMIT 1
    `).get(occurrenceId)?.origin_series_id ?? null;
  }
}
