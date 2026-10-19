import { randomUUID } from 'node:crypto';

import { and, desc, eq, inArray, ne } from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/index.js';
import { drillRuns, type DrillRunRow } from '../../infra/db/schema.js';
import type { DrillKind, DrillPhase } from '../drills/drill.js';
import { ACTIVE_STATUSES, RunStatus, type Run } from './run.types.js';

const parseJson = (value: string | null): unknown => {
  if (value === null) {
    return null;
  }

  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
};

const toDate = (value: string | null): Date | null =>
  value === null ? null : new Date(value);

const toRun = (row: DrillRunRow): Run => ({
  id: row.id,
  playerId: row.player_id,
  drillId: row.drill_id,
  kind: row.kind as DrillKind,
  status: row.status as RunStatus,
  phase: row.phase as DrillPhase,
  cursor: row.cursor,
  memory: parseJson(row.memory),
  lastStep: parseJson(row.last_step) as Run['lastStep'],
  reason: row.reason,
  retryAt: toDate(row.retry_at),
  bootId: row.boot_id,
  createdAt: new Date(row.created_at),
  startedAt: toDate(row.started_at),
  updatedAt: new Date(row.updated_at),
  endedAt: toDate(row.ended_at),
});

export type NewRun = Pick<
  Run,
  'playerId' | 'drillId' | 'kind' | 'status' | 'phase' | 'memory'
> & { bootId?: string; now: Date };

export class RunStore {
  constructor(private readonly db: AppDatabase) {}

  create(run: NewRun): Run {
    const now = run.now.toISOString();
    const started = run.status !== RunStatus.Queued;
    const row = this.db
      .insert(drillRuns)
      .values({
        id: randomUUID(),
        player_id: run.playerId,
        drill_id: run.drillId,
        kind: run.kind,
        status: run.status,
        phase: run.phase,
        memory: JSON.stringify(run.memory),
        boot_id: run.bootId ?? null,
        created_at: now,
        started_at: started ? now : null,
        updated_at: now,
      })
      .returning()
      .get();

    return toRun(row);
  }

  save(run: Run, now: Date): Run {
    const ended = !ACTIVE_STATUSES.includes(run.status) && run.endedAt === null;
    const updated: Run = {
      ...run,
      updatedAt: now,
      endedAt: ended ? now : run.endedAt,
    };

    this.db
      .update(drillRuns)
      .set({
        status: updated.status,
        phase: updated.phase,
        cursor: updated.cursor,
        memory: JSON.stringify(updated.memory),
        last_step: updated.lastStep ? JSON.stringify(updated.lastStep) : null,
        reason: updated.reason,
        retry_at: updated.retryAt?.toISOString() ?? null,
        started_at: updated.startedAt?.toISOString() ?? null,
        updated_at: now.toISOString(),
        ended_at: updated.endedAt?.toISOString() ?? null,
      })
      .where(eq(drillRuns.id, run.id))
      .run();

    return updated;
  }

  find(id: string): Run | null {
    const row = this.db
      .select()
      .from(drillRuns)
      .where(eq(drillRuns.id, id))
      .get();

    return row ? toRun(row) : null;
  }

  active(playerId: string): Run[] {
    return this.db
      .select()
      .from(drillRuns)
      .where(
        and(
          eq(drillRuns.player_id, playerId),
          inArray(drillRuns.status, ACTIVE_STATUSES),
        ),
      )
      .orderBy(drillRuns.created_at)
      .all()
      .map(toRun);
  }

  recent(playerId: string, limit: number): Run[] {
    return this.db
      .select()
      .from(drillRuns)
      .where(eq(drillRuns.player_id, playerId))
      .orderBy(desc(drillRuns.updated_at))
      .limit(limit)
      .all()
      .map(toRun);
  }

  // The newest run of a drill from an earlier boot, in any status.
  previous(playerId: string, drillId: string, bootId: string): Run | null {
    const row = this.db
      .select()
      .from(drillRuns)
      .where(
        and(
          eq(drillRuns.player_id, playerId),
          eq(drillRuns.drill_id, drillId),
          ne(drillRuns.boot_id, bootId),
        ),
      )
      .orderBy(desc(drillRuns.created_at))
      .limit(1)
      .get();

    return row ? toRun(row) : null;
  }

  forBoot(playerId: string, drillId: string, bootId: string): Run | null {
    const row = this.db
      .select()
      .from(drillRuns)
      .where(
        and(
          eq(drillRuns.player_id, playerId),
          eq(drillRuns.drill_id, drillId),
          eq(drillRuns.boot_id, bootId),
        ),
      )
      .orderBy(desc(drillRuns.created_at))
      .limit(1)
      .get();

    return row ? toRun(row) : null;
  }
}
