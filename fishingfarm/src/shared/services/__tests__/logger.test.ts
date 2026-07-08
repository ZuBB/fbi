import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { FISHING_BOT_NAME } from '../../constants/chat.js';
import { createLogger, formatLocalTimestamp } from '../logger.js';

describe('formatLocalTimestamp', () => {
  test('formats compact local time without year or timezone offset', () => {
    const timestamp = formatLocalTimestamp(new Date(2026, 6, 7, 4, 44, 40, 9));

    expect(timestamp).toBe('07-07T04:44:40.009');
    expect(timestamp.endsWith('Z')).toBe(false);
  });
});

describe('createLogger', () => {
  test('writes scoped log lines to the configured log file', () => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'fbi-logger-'));

    try {
      const logger = createLogger('CHAT', { console: null, logDir });

      logger.info('Twitch IRC connected', { channel: FISHING_BOT_NAME });
      logger.warn('Reconnect scheduled');

      const content = readFileSync(path.join(logDir, 'CHAT.log'), 'utf8');

      expect(content).toContain('[CHAT] [INFO] Twitch IRC connected');
      expect(content).toContain(`{ channel: '${FISHING_BOT_NAME}' }`);
      expect(content).toContain('[CHAT] [WARN] Reconnect scheduled');
    } finally {
      rmSync(logDir, { force: true, recursive: true });
    }
  });
});
