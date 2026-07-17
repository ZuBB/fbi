import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';

import type { AppDatabase } from '../../../infra/db/client.js';
import { outgoingMessages, timedSeriesState } from '../../../infra/db/schema.js';
import { toIso } from '../scheduler.utils.js';

export class TimedSeriesStore {
  constructor(private readonly db: AppDatabase) {}

  isCancelled(id: string): boolean {
    return this.db.select({ cancelled_at: timedSeriesState.cancelled_at })
      .from(timedSeriesState).where(eq(timedSeriesState.series_id, id)).limit(1).get()
      ?.cancelled_at != null;
  }

  cursor(id: string): number | null {
    const value = this.db.select({ last_processed_at: timedSeriesState.last_processed_at })
      .from(timedSeriesState).where(eq(timedSeriesState.series_id, id)).limit(1).get()
      ?.last_processed_at;
    if (!value) return null;
    const timeMs = Date.parse(value);
    return Number.isFinite(timeMs) ? timeMs : null;
  }

  setCursor(id: string, timeMs: number): void {
    this.db.insert(timedSeriesState).values({ series_id: id, last_processed_at: toIso(timeMs) })
      .onConflictDoUpdate({ target: timedSeriesState.series_id, set: {
        last_processed_at: sql`excluded.last_processed_at`,
        updated_at: sql`CURRENT_TIMESTAMP`,
      } }).run();
  }

  resetCursor(id: string): void {
    this.db.update(timedSeriesState).set({
      last_processed_at: null,
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(timedSeriesState.series_id, id),
      isNull(timedSeriesState.cancelled_at),
    )).run();
  }

  exists(id: string): boolean {
    return this.db.select({ series_id: timedSeriesState.series_id })
      .from(timedSeriesState)
      .where(eq(timedSeriesState.series_id, id))
      .unionAll(
        this.db.select({ series_id: sql<string>`${outgoingMessages.origin_series_id}` })
          .from(outgoingMessages).where(and(
            eq(outgoingMessages.origin_series_id, id),
            isNotNull(outgoingMessages.origin_series_id),
          )),
      ).limit(1).get() != null;
  }

  cancel(id: string, nowMs: number): void {
    this.db.transaction((tx): void => {
      tx.insert(timedSeriesState).values({ series_id: id, cancelled_at: toIso(nowMs) })
        .onConflictDoUpdate({ target: timedSeriesState.series_id, set: {
          cancelled_at: sql`excluded.cancelled_at`,
          last_processed_at: null,
          updated_at: sql`CURRENT_TIMESTAMP`,
        } }).run();
      tx.update(outgoingMessages).set({
        status: 'cancelled',
        updated_at: sql`CURRENT_TIMESTAMP`,
      }).where(and(
        eq(outgoingMessages.origin_series_id, id),
        eq(outgoingMessages.status, 'pending'),
      )).run();
    });
  }

  seriesForOccurrence(occurrenceId: string): string | null {
    return this.db.select({ origin_series_id: outgoingMessages.origin_series_id })
      .from(outgoingMessages).where(eq(outgoingMessages.origin_occurrence_id, occurrenceId))
      .limit(1).get()?.origin_series_id ?? null;
  }
}
