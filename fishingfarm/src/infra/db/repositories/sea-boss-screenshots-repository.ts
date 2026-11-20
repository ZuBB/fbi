import { and, asc, eq, gte, inArray, isNull, lt, lte } from 'drizzle-orm';

import {
  REQUESTED_SCREENSHOT,
  type SeaBossScreenshotStatus,
} from '../../../shared/protocol/sea-boss.js';
import type { AppDatabase } from '../client.js';
import {
  seaBosses,
  seaBossScreenshots,
  type SeaBossRow,
  type SeaBossScreenshotRow,
} from '../schema.js';

export type NewSeaBossScreenshot = {
  seaBossId: number;
  requestId: string;
  delaySeconds: number;
  status: Extract<SeaBossScreenshotStatus, 'requested' | 'no-overlay'>;
  requestedAt: string;
  overlays: number;
  error: string | null;
  createdAt: string;
};

export type SeaBossScreenshotResolution = {
  status: Extract<SeaBossScreenshotStatus, 'captured' | 'failed' | 'expired'>;
  capturedAt: string | null;
  filePath: string | null;
  width: number | null;
  height: number | null;
  error: string | null;
  details: unknown;
  resolvedAt: string;
};

export class SeaBossScreenshotsRepository {
  constructor(private readonly db: AppDatabase) {}

  // Bosses that appeared in [from, to] and were never asked for a frame.
  listBossesWithoutScreenshot(from: string, to: string): SeaBossRow[] {
    return this.db
      .select({ boss: seaBosses })
      .from(seaBosses)
      .leftJoin(
        seaBossScreenshots,
        eq(seaBossScreenshots.sea_boss_id, seaBosses.id),
      )
      .where(
        and(
          isNull(seaBossScreenshots.id),
          gte(seaBosses.appeared_at, from),
          lte(seaBosses.appeared_at, to),
        ),
      )
      .orderBy(asc(seaBosses.appeared_at), asc(seaBosses.id))
      .all()
      .map((row) => row.boss);
  }

  // One per boss; false means another request got there first.
  create(screenshot: NewSeaBossScreenshot): boolean {
    const result = this.db
      .insert(seaBossScreenshots)
      .values({
        sea_boss_id: screenshot.seaBossId,
        request_id: screenshot.requestId,
        delay_seconds: screenshot.delaySeconds,
        status: screenshot.status,
        requested_at: screenshot.requestedAt,
        overlays: screenshot.overlays,
        error: screenshot.error,
        resolved_at:
          screenshot.status === REQUESTED_SCREENSHOT
            ? null
            : screenshot.createdAt,
        created_at: screenshot.createdAt,
      })
      .onConflictDoNothing()
      .run();

    return result.changes > 0;
  }

  findByRequestId(requestId: string): SeaBossScreenshotRow | null {
    return (
      this.db
        .select()
        .from(seaBossScreenshots)
        .where(eq(seaBossScreenshots.request_id, requestId))
        .get() ?? null
    );
  }

  findBySeaBossId(seaBossId: number): SeaBossScreenshotRow | null {
    return (
      this.db
        .select()
        .from(seaBossScreenshots)
        .where(eq(seaBossScreenshots.sea_boss_id, seaBossId))
        .get() ?? null
    );
  }

  listRequestedBefore(cutoff: string): SeaBossScreenshotRow[] {
    return this.db
      .select()
      .from(seaBossScreenshots)
      .where(
        and(
          eq(seaBossScreenshots.status, REQUESTED_SCREENSHOT),
          lt(seaBossScreenshots.requested_at, cutoff),
        ),
      )
      .orderBy(asc(seaBossScreenshots.requested_at))
      .all();
  }

  listBySeaBossIds(seaBossIds: number[]): SeaBossScreenshotRow[] {
    if (seaBossIds.length === 0) return [];

    return this.db
      .select()
      .from(seaBossScreenshots)
      .where(inArray(seaBossScreenshots.sea_boss_id, seaBossIds))
      .all();
  }

  // Only a request still waiting resolves; false means it was resolved already.
  resolve(id: number, resolution: SeaBossScreenshotResolution): boolean {
    const result = this.db
      .update(seaBossScreenshots)
      .set({
        status: resolution.status,
        captured_at: resolution.capturedAt,
        file_path: resolution.filePath,
        width: resolution.width,
        height: resolution.height,
        error: resolution.error,
        details:
          resolution.details === undefined || resolution.details === null
            ? null
            : JSON.stringify(resolution.details),
        resolved_at: resolution.resolvedAt,
      })
      .where(
        and(
          eq(seaBossScreenshots.id, id),
          eq(seaBossScreenshots.status, REQUESTED_SCREENSHOT),
        ),
      )
      .run();

    return result.changes > 0;
  }
}
