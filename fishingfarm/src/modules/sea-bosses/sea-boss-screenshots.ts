import path from 'node:path';

import {
  SeaBossesRepository,
  type AppDatabase,
  type SeaBossRow,
} from '../../infra/db/index.js';
import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import { toSeaBossLabel } from '../../shared/protocol/sea-boss.js';
import type { Logger } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';
import type { OverlayLink, ScreenshotResult } from '../control/overlay-link.js';
import {
  decodeImage,
  findFrameFile,
  readDetailIso,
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
  // Logged paths are relative to it.
  workingDirectory?: string;
  now?: () => number;
  createRequestId?: () => string;
  saveFile?: (filePath: string, bytes: Uint8Array) => Promise<void>;
};

type ScreenshotService = ServiceLifecycle & {
  tick(): void;
  handleResult(result: ScreenshotResult): Promise<void>;
};

type OpenRequest = { boss: SeaBossRow; requestedAt: number; overlays: number };

const TICK_INTERVAL_MS = 1_000;
// A boss first seen this long after its frame was due gets none: the bot was
// down, and a late frame would not show what the delay is meant to show.
const LATE_LIMIT_MS = 30_000;
// How long the overlays have to answer before the request counts as lost.
const RESULT_TIMEOUT_MS = 30_000;
const CAPTURE_EVENT = 'screenshot.capture';
const NO_REASON_ERROR = 'The overlay gave no reason';
const UNREADABLE_IMAGE_ERROR = 'The image is not a readable data URL';
const CAPTURED_AT_DETAIL = 'capturedAt';
const TICK_TASK = 'ask for sea boss frames';
const STORE_TASK = 'store a sea boss frame';

const describe = (boss: SeaBossRow, atMs: number): Record<string, unknown> => ({
  seaBossId: boss.id,
  boss: toSeaBossLabel(boss.kind),
  appearedAt: boss.appeared_at,
  hp: boss.hp,
  statedSeconds: boss.stated_seconds,
  secondsAfterAppearance: secondsSince(boss.appeared_at, atMs),
});

// A set time after each sea boss appears, asks the overlays for a frame of the
// stream and saves the first one that comes back as a file, so what the stream
// showed can be compared with what the announcement said. Nothing goes to the
// database: open requests live in memory, and a frame already on disk is not
// asked for again after a restart.
export const createSeaBossScreenshotService = (
  options: ScreenshotServiceOptions,
): ScreenshotService => {
  const { db, logger, overlay, directory } = options;
  const now = options.now ?? Date.now;
  const createRequestId =
    options.createRequestId ?? ((): string => crypto.randomUUID());
  const saveFile = options.saveFile ?? saveFrameFile;
  const workingDirectory = options.workingDirectory ?? process.cwd();
  const delayMs = options.delaySeconds * MILLISECONDS_PER_SECOND;
  const bosses = new SeaBossesRepository(db);
  // By request ID; an answer takes its request out before the file is saved,
  // so a second overlay's answer finds nothing.
  const open = new Map<string, OpenRequest>();
  // Bosses still in the due window that were already dealt with.
  const handled = new Set<number>();
  let timer: ReturnType<typeof setInterval> | null = null;
  let unsubscribe: (() => void) | null = null;

  const request = (boss: SeaBossRow, nowMs: number): void => {
    handled.add(boss.id);

    const existing = findFrameFile(directory, boss);

    if (existing) {
      logger.info(`Frame of ${toSeaBossLabel(boss.kind)} is already saved`, {
        ...describe(boss, nowMs),
        filePath: path.relative(workingDirectory, existing),
      });
      return;
    }

    const requestId = createRequestId();
    const overlays = overlay.send({
      type: CAPTURE_EVENT,
      requestId,
      label: toFrameLabel(boss),
    });
    const details = { ...describe(boss, nowMs), requestId, overlays };

    if (overlays === 0) {
      logger.warn('No overlay connected to take the sea boss frame', details);
      return;
    }

    open.set(requestId, { boss, requestedAt: nowMs, overlays });
    logger.info(
      `Asked the overlay for a frame of ${toSeaBossLabel(boss.kind)}`,
      details,
    );
  };

  const tick = (): void => {
    const nowMs = now();
    const due = bosses.listAppearedBetween(
      new Date(nowMs - delayMs - LATE_LIMIT_MS).toISOString(),
      new Date(nowMs - delayMs).toISOString(),
    );
    const dueIds = new Set(due.map((boss) => boss.id));

    for (const id of handled) {
      if (!dueIds.has(id)) handled.delete(id);
    }
    for (const boss of due) {
      if (!handled.has(boss.id)) request(boss, nowMs);
    }
    for (const [requestId, entry] of open) {
      if (nowMs - entry.requestedAt < RESULT_TIMEOUT_MS) continue;

      open.delete(requestId);
      logger.warn('No overlay sent the sea boss frame in time', {
        ...describe(entry.boss, nowMs),
        requestId,
        overlays: entry.overlays,
        requestedAt: new Date(entry.requestedAt).toISOString(),
      });
    }
  };

  const fail = (
    entry: OpenRequest,
    result: ScreenshotResult,
    error: string,
  ): void => {
    logger.warn(`Could not get a frame of ${toSeaBossLabel(entry.boss.kind)}`, {
      ...describe(entry.boss, now()),
      requestId: result.requestId,
      error,
      details: result.details ?? null,
    });
  };

  const save = async (
    entry: OpenRequest,
    result: ScreenshotResult,
  ): Promise<void> => {
    const { boss } = entry;
    const image = decodeImage(result.image);

    if (!image) {
      fail(entry, result, UNREADABLE_IMAGE_ERROR);
      return;
    }

    const filePath = path.join(
      directory,
      toFrameFileName(boss, image.extension),
    );
    const relativePath = path.relative(workingDirectory, filePath);

    try {
      await saveFile(filePath, image.bytes);
    } catch (error) {
      fail(entry, result, `Could not save ${relativePath}: ${String(error)}`);
      return;
    }

    const capturedAt = readDetailIso(result.details, CAPTURED_AT_DETAIL);

    logger.info(
      `Saved a frame of ${toSeaBossLabel(boss.kind)}: ${relativePath}`,
      {
        ...describe(boss, capturedAt ? Date.parse(capturedAt) : now()),
        requestId: result.requestId,
        capturedAt,
        bytes: image.bytes.length,
        details: result.details ?? null,
      },
    );
  };

  const handleResult = async (result: ScreenshotResult): Promise<void> => {
    const entry = open.get(result.requestId);

    if (!entry) {
      logger.warn('Screenshot answer came too late, twice or unasked', {
        requestId: result.requestId,
        ok: result.ok,
        error: result.error ?? null,
      });
      return;
    }

    open.delete(result.requestId);

    if (!result.ok) {
      fail(entry, result, result.error ?? NO_REASON_ERROR);
      return;
    }

    await save(entry, result);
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
        directory: path.relative(workingDirectory, directory),
      });
    },
    async stop(): Promise<void> {
      if (timer) clearInterval(timer);
      timer = null;
      unsubscribe?.();
      unsubscribe = null;
      open.clear();
    },
  };
};
