import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { SeaBossesRepository } from '../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import type { ControlEvent } from '../../../shared/protocol/control.js';
import type { Logger } from '../../../shared/services/logger.js';
import { createOverlayLink } from '../../control/overlay-link.js';
import { createSeaBossScreenshotService } from '../sea-boss-screenshots.js';

type LogLine = { level: string; message: string };

const T0 = Date.parse('2026-11-20T10:10:20.415Z');
const PNG_BYTES = [137, 80, 78, 71];
const IMAGE = `data:image/png;base64,${Buffer.from(PNG_BYTES).toString('base64')}`;
const FRAME_NAME = '2026-11-20T10-10-20-415Z-giant-octopus-1';

describe('sea boss screenshots', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let directory: string;
  let nowMs: number;
  let sent: ControlEvent[];
  let overlays: number;
  let saved: { filePath: string; bytes: number[] }[];
  let logs: LogLine[];
  let service: ReturnType<typeof createSeaBossScreenshotService>;

  const recordingLogger = (): Logger => {
    const record =
      (level: string) =>
      (message: string): void => {
        logs.push({ level, message });
      };

    return {
      debug: record('debug'),
      info: record('info'),
      warn: record('warn'),
      error: record('error'),
    } as unknown as Logger;
  };

  const warnings = (): string[] =>
    logs.filter((line) => line.level === 'warn').map((line) => line.message);

  const answer = (
    result: Partial<Parameters<typeof service.handleResult>[0]>,
  ): Promise<void> =>
    service.handleResult({
      type: 'screenshot.result',
      requestId: 'request-1',
      ok: true,
      image: IMAGE,
      ...result,
    });

  beforeEach(() => {
    db = createInMemoryDatabase();
    directory = mkdtempSync(path.join(tmpdir(), 'sea-boss-frames-'));
    nowMs = T0;
    sent = [];
    overlays = 1;
    saved = [];
    logs = [];
    let requests = 0;
    const overlay = createOverlayLink();
    overlay.attach((event) => {
      sent.push(event);
      return overlays;
    });
    service = createSeaBossScreenshotService({
      db,
      logger: recordingLogger(),
      overlay,
      delaySeconds: 20,
      directory,
      workingDirectory: path.dirname(directory),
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

  afterEach(() => {
    closeInMemoryDatabase(db);
    rmSync(directory, { recursive: true, force: true });
  });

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
  });

  test('warns once when no overlay was there', () => {
    overlays = 0;
    nowMs = T0 + 20_000;
    service.tick();
    service.tick();

    expect(sent).toHaveLength(1);
    expect(warnings()).toEqual([
      'No overlay connected to take the sea boss frame',
    ]);
  });

  test('skips a boss first seen long after its frame was due', () => {
    nowMs = T0 + 51_000;
    service.tick();

    expect(sent).toEqual([]);
  });

  test('does not ask again for a frame already on disk', () => {
    writeFileSync(path.join(directory, `${FRAME_NAME}.jpg`), 'frame');
    nowMs = T0 + 20_000;
    service.tick();

    expect(sent).toEqual([]);
    expect(logs).toContainEqual({
      level: 'info',
      message: 'Frame of Гігантський Восьминіг is already saved',
    });
  });

  test('saves the first frame and turns away a second one', async () => {
    nowMs = T0 + 20_000;
    service.tick();

    await Promise.all([answer({}), answer({})]);

    expect(saved).toEqual([
      { filePath: path.join(directory, `${FRAME_NAME}.png`), bytes: PNG_BYTES },
    ]);
    expect(logs).toContainEqual({
      level: 'info',
      message: `Saved a frame of Гігантський Восьминіг: ${path.basename(directory)}/${FRAME_NAME}.png`,
    });
    expect(warnings()).toEqual([
      'Screenshot answer came too late, twice or unasked',
    ]);
  });

  test('warns with what the overlay says went wrong', async () => {
    nowMs = T0 + 20_000;
    service.tick();
    await answer({
      ok: false,
      image: undefined,
      error: 'No playing video on the page',
    });

    expect(saved).toEqual([]);
    expect(warnings()).toEqual([
      'Could not get a frame of Гігантський Восьминіг',
    ]);
  });

  test('saves nothing for an answer that is not an image', async () => {
    nowMs = T0 + 20_000;
    service.tick();
    await answer({ image: 'data:text/html;base64,PGI+' });

    expect(saved).toEqual([]);
    expect(warnings()).toEqual([
      'Could not get a frame of Гігантський Восьминіг',
    ]);
  });

  test('gives up on a request nobody answered', async () => {
    nowMs = T0 + 20_000;
    service.tick();
    nowMs = T0 + 50_001;
    service.tick();
    await answer({});

    expect(saved).toEqual([]);
    expect(warnings()).toEqual([
      'No overlay sent the sea boss frame in time',
      'Screenshot answer came too late, twice or unasked',
    ]);
  });
});
