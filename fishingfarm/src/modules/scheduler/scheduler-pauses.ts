import { and, asc, eq, isNull, lte, or, sql } from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/client.js';
import { schedulerPauses } from '../../infra/db/schema.js';
import type { Logger } from '../../shared/index.js';
import { PROBE_PASSABLE_PAUSE_REASONS } from './mute-pauses.js';
import type {
  PauseScope,
  PauseState,
  SchedulerLane,
} from './scheduler.types.js';
import { toIso } from './scheduler.utils.js';

type PauseRow = typeof schedulerPauses.$inferSelect;

const EMERGENCY_VALUE = 'emergency';
const URGENT_VALUE = 'urgent';
const PROBE_VALUE = 'probe';
const ALL_PAUSE_SCOPE = 'all';
const PLAYER_KEY_SEPARATOR = ':';

// The table's key is the reason, suffixed with the player for a pause that
// holds only that player.
const keyOf = (reason: string, playerId: string | null): string =>
  playerId ? `${reason}${PLAYER_KEY_SEPARATOR}${playerId}` : reason;

const toPauseState = (row: PauseRow): PauseState => ({
  reason: row.player_id
    ? row.reason.slice(0, -(row.player_id.length + PLAYER_KEY_SEPARATOR.length))
    : row.reason,
  playerId: row.player_id,
  scope: row.scope,
  until: row.until === null ? null : new Date(row.until),
});

// Pauses hold everyone or a single player. A `normal` pause holds urgent
// work; an `all` pause holds emergency work too.
export class SchedulerPauses {
  constructor(
    private readonly db: AppDatabase,
    private readonly logger: Logger,
    private readonly nowMs: () => number,
    private readonly notifyChange: () => void,
  ) {}

  set(
    reason: string,
    until: string | null,
    scope: PauseScope,
    playerId: string | null,
  ): void {
    const key = keyOf(reason, playerId);
    this.db
      .insert(schedulerPauses)
      .values({ reason: key, player_id: playerId, scope, until })
      .onConflictDoUpdate({
        target: schedulerPauses.reason,
        set: { scope, until, updated_at: sql`CURRENT_TIMESTAMP` },
      })
      .run();
    this.logger.info('Scheduler paused', { reason, playerId, scope, until });
    this.notifyChange();
  }

  // Keeps the later deadline when the same hard pause is reported again.
  extendAll(reason: string, until: Date, playerId: string | null): void {
    const existing = this.db
      .select({ until: schedulerPauses.until })
      .from(schedulerPauses)
      .where(eq(schedulerPauses.reason, keyOf(reason, playerId)))
      .get();
    const existingUntilMs = existing?.until ? Date.parse(existing.until) : NaN;
    const untilMs = Number.isFinite(existingUntilMs)
      ? Math.max(existingUntilMs, until.getTime())
      : until.getTime();
    this.set(reason, toIso(untilMs), ALL_PAUSE_SCOPE, playerId);
  }

  resume(reason: string, playerId: string | null): void {
    const result = this.db
      .delete(schedulerPauses)
      .where(eq(schedulerPauses.reason, keyOf(reason, playerId)))
      .run();
    if (result.changes > 0) {
      this.logger.info('Scheduler resumed', { reason, playerId });
    }
    this.notifyChange();
  }

  // Without a player, every pause; with one, the pauses that hold that player.
  list(playerId?: string): PauseState[] {
    this.clearExpired();
    const query = this.db.select().from(schedulerPauses);
    const rows =
      playerId === undefined
        ? query.orderBy(asc(schedulerPauses.reason)).all()
        : query
            .where(
              or(
                isNull(schedulerPauses.player_id),
                eq(schedulerPauses.player_id, playerId),
              ),
            )
            .orderBy(asc(schedulerPauses.reason))
            .all();
    return rows.map(toPauseState);
  }

  // Probes go last, so they never hold up other work. Under a hard pause only
  // a probe may pass, and only while every hard pause is probe-passable.
  claimableLanes(playerId: string): SchedulerLane[] {
    const pauses = this.list(playerId);
    const hardPauses = pauses.filter(
      (pause): boolean => pause.scope === ALL_PAUSE_SCOPE,
    );
    if (hardPauses.length > 0) {
      return hardPauses.every((pause): boolean =>
        PROBE_PASSABLE_PAUSE_REASONS.has(pause.reason),
      )
        ? [PROBE_VALUE]
        : [];
    }
    return pauses.length > 0
      ? [EMERGENCY_VALUE, PROBE_VALUE]
      : [EMERGENCY_VALUE, URGENT_VALUE, PROBE_VALUE];
  }

  clearExpired(): void {
    const expired = and(
      sql`${schedulerPauses.until} IS NOT NULL`,
      lte(schedulerPauses.until, toIso(this.nowMs())),
    );
    const rows = this.db.select().from(schedulerPauses).where(expired).all();
    if (rows.length === 0) return;
    this.db.delete(schedulerPauses).where(expired).run();
    for (const row of rows) {
      this.logger.info('Scheduler pause expired', toPauseState(row));
    }
    this.notifyChange();
  }
}
