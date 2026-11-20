import path from 'node:path';

import {
  SeaBossesRepository,
  SeaBossScreenshotsRepository,
  type AppDatabase,
  type SeaBossRow,
  type SeaBossScreenshotRow,
} from '../../infra/db/index.js';
import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import {
  CAPTURED_SCREENSHOT,
  EXPIRED_SCREENSHOT,
  FAILED_SCREENSHOT,
  NO_OVERLAY_SCREENSHOT,
  REQUESTED_SCREENSHOT,
} from '../../shared/protocol/sea-boss.js';
import type { Logger } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';
import type { OverlayLink, ScreenshotResult } from '../control/overlay-link.js';
import {
  decodeImage,
  readDetailIso,
  readDetailNumber,
  saveFrameFile,
  secondsSince,
  toFrameFileName,
  toFrameLabel,
} from './sea-boss-frame-file.js';

type ScreenshotServiceOptions = {
  db: AppDatabase;
  logger: Logger;
  overlay: OverlayLink;
  delaySeconds: number;
  // Where the frames go.
  directory: string;
  // File paths are stored relative to it.
  workingDirectory?: string;
  now?: () => number;
  createRequestId?: () => string;
  saveFile?: (filePath: string, bytes: Uint8Array) => Promise<void>;
};

type ScreenshotService = ServiceLifecycle & {
  tick(): void;
  handleResult(result: ScreenshotResult): Promise<void>;
};

const TICK_INTERVAL_MS = 1_000;
// A boss first seen this long after its frame was due gets none: the bot was
// down, and a late frame would not show what the delay is meant to show.
const LATE_LIMIT_MS = 30_000;
// How long the overlays have to answer before the request counts as lost.
const RESULT_TIMEOUT_MS = 30_000;
const CAPTURE_EVENT = 'screenshot.capture';
const NO_OVERLAY_ERROR = 'No overlay was connected';
const TIMEOUT_ERROR = 'No overlay answered in time';
const NO_REASON_ERROR = 'The overlay gave no reason';
const UNREADABLE_IMAGE_ERROR = 'The image is not a readable data URL';
const MISSING_BOSS_ERROR = 'The sea boss is gone';
const CAPTURED_AT_DETAIL = 'capturedAt';
const WIDTH_DETAIL = 'width';
const HEIGHT_DETAIL = 'height';
const TICK_TASK = 'ask for sea boss frames';
const STORE_TASK = 'store a sea boss frame';

// A set time after each sea boss appears, asks the overlays for a frame of the
// stream and saves the first one that comes back, so what the stream showed
// can be compared with what the announcement said.
export const createSeaBossScreenshotService = (
  options: ScreenshotServiceOptions,
): ScreenshotService => {
  const { db, logger, overlay } = options;
  const now = options.now ?? Date.now;
  const createRequestId =
    options.createRequestId ?? ((): string => crypto.randomUUID());
  const saveFile = options.saveFile ?? saveFrameFile;
  const workingDirectory = options.workingDirectory ?? process.cwd();
  const delayMs = options.delaySeconds * MILLISECONDS_PER_SECOND;
  const bosses = new SeaBossesRepository(db);
  const screenshots = new SeaBossScreenshotsRepository(db);
  // Requests whose image is being saved, so a second overlay's answer is
  // turned away before the first one is stored.
  const saving = new Set<string>();
  let timer: ReturnType<typeof setInterval> | null = null;
  let unsubscribe: (() => void) | null = null;

  const request = (boss: SeaBossRow, nowMs: number): void => {
    const requestId = createRequestId();
    const requestedAt = new Date(nowMs).toISOString();
    // The tick runs synchronously, so no answer can arrive before the row
    // below exists.
    const overlays = overlay.send({
      type: CAPTURE_EVENT,
      requestId,
      label: toFrameLabel(boss),
    });
    const created = screenshots.create({
      seaBossId: boss.id,
      requestId,
      delaySeconds: options.delaySeconds,
      status: overlays > 0 ? REQUESTED_SCREENSHOT : NO_OVERLAY_SCREENSHOT,
      requestedAt,
      overlays,
      error: overlays > 0 ? null : NO_OVERLAY_ERROR,
      createdAt: requestedAt,
    });
    const details = {
      seaBossId: boss.id,
      name: boss.name,
      appearedAt: boss.appeared_at,
      secondsAfterAppearance: secondsSince(boss.appeared_at, nowMs),
      requestId,
      overlays,
    };

    if (!created) {
      logger.warn('Sea boss frame was already asked for', details);
    } else if (overlays === 0) {
      logger.warn('No overlay connected to take the sea boss frame', details);
    } else {
      logger.info(`Asked the overlay for a frame of ${boss.name}`, details);
    }
  };

  const expire = (row: SeaBossScreenshotRow, nowMs: number): void => {
    if (saving.has(row.request_id)) return;

    const resolved = screenshots.resolve(row.id, {
      status: EXPIRED_SCREENSHOT,
      capturedAt: null,
      filePath: null,
      width: null,
      height: null,
      error: TIMEOUT_ERROR,
      details: null,
      resolvedAt: new Date(nowMs).toISOString(),
    });

    if (resolved) {
      logger.warn('No overlay sent the sea boss frame in time', {
        seaBossId: row.sea_boss_id,
        requestId: row.request_id,
        requestedAt: row.requested_at,
        overlays: row.overlays,
      });
    }
  };

  const tick = (): void => {
    const nowMs = now();
    const dueBy = new Date(nowMs - delayMs).toISOString();
    const lateFrom = new Date(nowMs - delayMs - LATE_LIMIT_MS).toISOString();
    const timedOutBefore = new Date(nowMs - RESULT_TIMEOUT_MS).toISOString();

    for (const boss of screenshots.listBossesWithoutScreenshot(
      lateFrom,
      dueBy,
    )) {
      request(boss, nowMs);
    }
    for (const row of screenshots.listRequestedBefore(timedOutBefore)) {
      expire(row, nowMs);
    }
  };

  const fail = (
    row: SeaBossScreenshotRow,
    result: ScreenshotResult,
    error: string,
  ): void => {
    screenshots.resolve(row.id, {
      status: FAILED_SCREENSHOT,
      capturedAt: null,
      filePath: null,
      width: null,
      height: null,
      error,
      details: result.details ?? null,
      resolvedAt: new Date(now()).toISOString(),
    });
    logger.warn('The overlay could not take the sea boss frame', {
      seaBossId: row.sea_boss_id,
      requestId: row.request_id,
      error,
      details: result.details ?? null,
    });
  };

  const save = async (
    row: SeaBossScreenshotRow,
    result: ScreenshotResult,
  ): Promise<void> => {
    const boss = bosses.findById(row.sea_boss_id);
    const image = decodeImage(result.image);

    if (!boss || !image) {
      fail(row, result, boss ? UNREADABLE_IMAGE_ERROR : MISSING_BOSS_ERROR);
      return;
    }

    const filePath = path.join(
      options.directory,
      toFrameFileName(boss, image.extension),
    );
    const relativePath = path.relative(workingDirectory, filePath);
    const capturedAt =
      readDetailIso(result.details, CAPTURED_AT_DETAIL) ??
      new Date(now()).toISOString();

    try {
      await saveFile(filePath, image.bytes);
    } catch (error) {
      fail(row, result, `Could not save ${relativePath}: ${String(error)}`);
      return;
    }

    screenshots.resolve(row.id, {
      status: CAPTURED_SCREENSHOT,
      capturedAt,
      filePath: relativePath,
      width: readDetailNumber(result.details, WIDTH_DETAIL),
      height: readDetailNumber(result.details, HEIGHT_DETAIL),
      error: null,
      details: result.details ?? null,
      resolvedAt: new Date(now()).toISOString(),
    });
    logger.info(`Saved a frame of ${boss.name}: ${relativePath}`, {
      seaBossId: boss.id,
      requestId: row.request_id,
      appearedAt: boss.appeared_at,
      capturedAt,
      secondsAfterAppearance: secondsSince(
        boss.appeared_at,
        Date.parse(capturedAt),
      ),
      announcedHp: boss.announced_hp,
      announcedMinutes: boss.announced_minutes,
      bytes: image.bytes.length,
      details: result.details ?? null,
    });
  };

  const handleResult = async (result: ScreenshotResult): Promise<void> => {
    const row = screenshots.findByRequestId(result.requestId);

    if (!row) {
      logger.warn('Screenshot answer for an unknown request', {
        requestId: result.requestId,
        ok: result.ok,
      });
      return;
    }
    if (row.status !== REQUESTED_SCREENSHOT || saving.has(row.request_id)) {
      logger.warn('Screenshot answer came too late or twice', {
        seaBossId: row.sea_boss_id,
        requestId: row.request_id,
        status: row.status,
        ok: result.ok,
        error: result.error ?? null,
      });
      return;
    }
    if (!result.ok) {
      fail(row, result, result.error ?? NO_REASON_ERROR);
      return;
    }

    saving.add(row.request_id);
    try {
      await save(row, result);
    } finally {
      saving.delete(row.request_id);
    }
  };

  const safely = (action: () => void | Promise<void>, task: string): void => {
    Promise.resolve()
      .then(action)
      .catch((error: unknown): void => {
        logger.error(`Failed to ${task}`, { error });
      });
  };

  return {
    tick,
    handleResult,
    async start(): Promise<void> {
      unsubscribe = overlay.onScreenshot((result): void =>
        safely(() => handleResult(result), STORE_TASK),
      );
      safely(tick, TICK_TASK);
      timer = setInterval(
        (): void => safely(tick, TICK_TASK),
        TICK_INTERVAL_MS,
      );
      logger.info('Sea boss frames on', {
        delaySeconds: options.delaySeconds,
        directory: path.relative(workingDirectory, options.directory),
      });
    },
    async stop(): Promise<void> {
      if (timer) clearInterval(timer);
      timer = null;
      unsubscribe?.();
      unsubscribe = null;
    },
  };
};
