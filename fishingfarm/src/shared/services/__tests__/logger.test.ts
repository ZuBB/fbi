import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { FISHING_BOT_NAME } from '../../constants/chat.js';
import { createLogger, formatLocalHourKey, formatLocalTimestamp } from '../logger.js';

describe('formatLocalTimestamp', () => {
  test('formats local time with an uppercase month code', () => {
    const date = new Date(2026, 6, 7, 4, 44, 40, 9);
    const timestamp = formatLocalTimestamp(date);

    expect(timestamp).toBe('JUL07T04:44:40.009');
    expect(timestamp.endsWith('Z')).toBe(false);
  });
});

describe('formatLocalHourKey', () => {
  test('formats a separate local hour key for scheduling logs', () => {
    expect(formatLocalHourKey(new Date(2026, 0, 9, 4, 44, 40, 9))).toBe('JAN09T04');
  });
});

describe('createLogger', () => {
  test('writes scoped log lines to the configured log file', () => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'fbi-logger-'));

    try {
      const logger = createLogger('CHAT', { console: null, logDir });
      const observedAt = new Date(2026, 6, 7, 4, 44, 40, 9);

      logger.info('Twitch IRC connected', {
        channel: FISHING_BOT_NAME,
        observedAt: observedAt.toISOString(),
      });
      logger.warn('Reconnect scheduled');

      const content = readFileSync(path.join(logDir, 'CHAT.log'), 'utf8');

      expect(content).toContain('[CHAT] [INFO] Twitch IRC connected');
      expect(content).toContain(`channel: '${FISHING_BOT_NAME}'`);
      expect(content).toContain(`observedAt: '${formatLocalTimestamp(observedAt)}'`);
      expect(content).not.toContain(`observedAt: '${observedAt.toISOString()}'`);
      expect(content).toContain('[CHAT] [WARN] Reconnect scheduled');
    } finally {
      rmSync(logDir, { force: true, recursive: true });
    }
  });

  test('streams chatter system, connection, and message records into separate files', () => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'fbi-chat-loggers-'));

    try {
      createLogger('CHAT', { console: null, logDir }).error('Recovery failed');
      createLogger('CHAT-CONN', { console: null, logDir }).info('PONG received');
      createLogger('CHAT-MSG', { console: null, logDir }).info('Incoming message', {
        text: 'hello',
      });

      expect(readFileSync(path.join(logDir, 'CHAT.log'), 'utf8')).toContain('Recovery failed');
      expect(readFileSync(path.join(logDir, 'CHAT-CONN.log'), 'utf8')).toContain('PONG received');
      expect(readFileSync(path.join(logDir, 'CHAT-MSG.log'), 'utf8')).toContain("text: 'hello'");
      expect(readFileSync(path.join(logDir, 'CHAT.log'), 'utf8')).not.toContain('Incoming message');
    } finally {
      rmSync(logDir, { force: true, recursive: true });
    }
  });
});
