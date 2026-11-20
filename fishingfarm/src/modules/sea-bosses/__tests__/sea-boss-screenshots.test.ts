import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  SeaBossesRepository,
  seaBossScreenshots,
} from '../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import type { ControlEvent } from '../../../shared/protocol/control.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { createOverlayLink } from '../../control/overlay-link.js';
import { createSeaBossScreenshotService } from '../sea-boss-screenshots.js';

const T0 = Date.parse('2026-11-20T10:10:20.415Z');
const PNG_BYTES = [137, 80, 78, 71];
const IMAGE = `data:image/png;base64,${Buffer.from(PNG_BYTES).toString('base64')}`;

describe('sea boss screenshots', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let nowMs: number;
  let sent: ControlEvent[];
  let overlays: number;
  let saved: { filePath: string; bytes: number[] }[];
  let requests: number;
  let service: ReturnType<typeof createSeaBossScreenshotService>;

  beforeEach(() => {
    db = createInMemoryDatabase();
    nowMs = T0;
    sent = [];
    overlays = 1;
    saved = [];
    requests = 0;
    const overlay = createOverlayLink();
    overlay.attach((event) => {
      sent.push(event);
      return overlays;
    });
    service = createSeaBossScreenshotService({
      db,
      logger: createNoopLogger(),
      overlay,
      delaySeconds: 20,
      directory: '/farm/data/screenshots/sea-bosses',
      workingDirectory: '/farm',
      now: () => nowMs,
      createRequestId: () => `request-${(requests += 1)}`,
      saveFile: async (filePath, bytes) => {
        saved.push({ filePath, bytes: [...bytes] });
      },
    });
    new SeaBossesRepository(db).recordAppearance({
      messageId: 'octopus',
      name: 'Гігантський Восьминіг',
      marker: '🐙',
      announcedHp: 2500,
      announcedMinutes: 15,
      appearedAt: new Date(T0).toISOString(),
      createdAt: new Date(T0).toISOString(),
    });
  });

  afterEach(() => closeInMemoryDatabase(db));

  const rows = (): (typeof seaBossScreenshots.$inferSelect)[] =>
    db.select().from(seaBossScreenshots).all();

  test('asks the overlays once, when the delay has passed', () => {
    nowMs = T0 + 19_000;
    service.tick();
    expect(sent).toEqual([]);

    nowMs = T0 + 20_000;
    service.tick();
    service.tick();

    expect(sent).toEqual([
      {
        type: 'screenshot.capture',
        requestId: 'request-1',
        label: '🐙 Гігантський Восьминіг HP 2500 | 15 min',
      },
    ]);
    expect(rows()).toEqual([
      expect.objectContaining({
        sea_boss_id: 1,
        request_id: 'request-1',
        delay_seconds: 20,
        status: 'requested',
        overlays: 1,
        requested_at: new Date(T0 + 20_000).toISOString(),
      }),
    ]);
  });

  test('notes that no overlay was there and does not ask again', () => {
    overlays = 0;
    nowMs = T0 + 20_000;
    service.tick();
    service.tick();

    expect(sent).toHaveLength(1);
    expect(rows()).toEqual([
      expect.objectContaining({
        status: 'no-overlay',
        overlays: 0,
        error: 'No overlay was connected',
      }),
    ]);
  });

  test('skips a boss first seen long after its frame was due', () => {
    nowMs = T0 + 51_000;
    service.tick();

    expect(sent).toEqual([]);
    expect(rows()).toEqual([]);
  });

  test('saves the first frame and turns away a second one', async () => {
    nowMs = T0 + 20_000;
    service.tick();
    const details = {
      capturedAt: new Date(T0 + 20_300).toISOString(),
      width: 1920,
      height: 1080,
      visibility: 'visible',
    };

    await Promise.all([
      service.handleResult({
        type: 'screenshot.result',
        requestId: 'request-1',
        ok: true,
        image: IMAGE,
        details,
      }),
      service.handleResult({
        type: 'screenshot.result',
        requestId: 'request-1',
        ok: true,
        image: IMAGE,
        details,
      }),
    ]);

    expect(saved).toEqual([
      {
        filePath:
          '/farm/data/screenshots/sea-bosses/2026-11-20T10-10-20-415Z-giant-octopus-1.png',
        bytes: PNG_BYTES,
      },
    ]);
    expect(rows()).toEqual([
      expect.objectContaining({
        status: 'captured',
        captured_at: details.capturedAt,
        file_path:
          'data/screenshots/sea-bosses/2026-11-20T10-10-20-415Z-giant-octopus-1.png',
        width: 1920,
        height: 1080,
        details: JSON.stringify(details),
        error: null,
      }),
    ]);
  });

  test('keeps what the overlay says went wrong', async () => {
    nowMs = T0 + 20_000;
    service.tick();
    await service.handleResult({
      type: 'screenshot.result',
      requestId: 'request-1',
      ok: false,
      error: 'No playing video on the page',
      details: { videos: 0 },
    });

    expect(saved).toEqual([]);
    expect(rows()).toEqual([
      expect.objectContaining({
        status: 'failed',
        error: 'No playing video on the page',
        details: JSON.stringify({ videos: 0 }),
      }),
    ]);
  });

  test('fails a frame that is not an image', async () => {
    nowMs = T0 + 20_000;
    service.tick();
    await service.handleResult({
      type: 'screenshot.result',
      requestId: 'request-1',
      ok: true,
      image: 'data:text/html;base64,PGI+',
    });

    expect(saved).toEqual([]);
    expect(rows()).toEqual([
      expect.objectContaining({
        status: 'failed',
        error: 'The image is not a readable data URL',
      }),
    ]);
  });

  test('gives up on a request nobody answered', async () => {
    nowMs = T0 + 20_000;
    service.tick();
    nowMs = T0 + 50_001;
    service.tick();
    await service.handleResult({
      type: 'screenshot.result',
      requestId: 'request-1',
      ok: true,
      image: IMAGE,
    });

    expect(saved).toEqual([]);
    expect(rows()).toEqual([
      expect.objectContaining({
        status: 'expired',
        error: 'No overlay answered in time',
      }),
    ]);
  });
});
