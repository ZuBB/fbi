import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { getLogger } from '@logtape/logtape';

import {
  formatLocalHourKey,
  formatLocalTimestamp,
} from '../../utils/local-time.js';
import { initializeLogging, shutdownLogging } from '../logger.js';

describe('formatLocalTimestamp', () => {
  test('formats local time with an uppercase month code', () => {
    const date = new Date(2026, 6, 7, 4, 44, 40, 9);
    expect(formatLocalTimestamp(date)).toBe('JUL07T04:44:40.009');
  });
});

describe('formatLocalHourKey', () => {
  test('formats a separate local hour key for scheduling logs', () => {
    expect(formatLocalHourKey(new Date(2026, 0, 9, 4, 44, 40, 9))).toBe(
      'JAN09T04',
    );
  });
});

const readLog = (dir: string, service: string, startedAt: string): string => {
  const weekDir = readdirSync(dir).find((entry): boolean =>
    entry.startsWith('logs-'),
  );
  if (!weekDir) throw new Error('Missing weekly log directory');
  expect(weekDir).toEndWith(`-started-at-${startedAt}`);
  return readFileSync(path.join(dir, weekDir, `${service}.log`), 'utf8');
};

describe('LogTape destinations', () => {
  test('writes a weekly human-readable service log with Warsaw timestamps', async () => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'fbi-logger-'));
    try {
      const startedAt = 'JUL28T14:32:10.123';
      await initializeLogging({
        console: false,
        logDir,
        serviceName: 'twitch',
        startedAt,
      });
      const logger = getLogger(['fishingfarm', 'system']);
      logger.info('Twitch IRC connected', { channel: 'game' });
      await shutdownLogging();

      const log = readLog(logDir, 'twitch', startedAt);
      expect(log).toContain('[system] [INFO] Twitch IRC connected');
      expect(log).not.toContain('channel');
      expect(log).toMatch(/^\[[A-Z]{3}\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\]/);
    } finally {
      rmSync(logDir, { force: true, recursive: true });
    }
  });
});
