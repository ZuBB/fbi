import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createChatAuditLogger, createLogger } from '../logger.js';
import { formatLocalHourKey, formatLocalTimestamp } from '../../utils/local-time.js';

describe('formatLocalTimestamp', () => {
  test('formats local time with an uppercase month code', () => {
    const date = new Date(2026, 6, 7, 4, 44, 40, 9);
    expect(formatLocalTimestamp(date)).toBe('JUL07T04:44:40.009');
  });
});

describe('formatLocalHourKey', () => {
  test('formats a separate local hour key for scheduling logs', () => {
    expect(formatLocalHourKey(new Date(2026, 0, 9, 4, 44, 40, 9))).toBe('JAN09T04');
  });
});

describe('tslog destinations', () => {
  test('writes equivalent human and JSON records with safe timestamps and masking', async () => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'fbi-logger-'));
    try {
      const logger = createLogger('network', { logDir, stderr: false, stdout: false });
      logger.info({ event: 'twitch.connected', token: 'secret', channel: 'game' },
        'Twitch IRC connected');
      await logger.flush();

      const human = readFileSync(path.join(logDir, 'network.log'), 'utf8');
      const json = JSON.parse(readFileSync(path.join(logDir, 'network.jsonl'), 'utf8')) as Record<string, unknown>;
      expect(human).toContain('[network] [INFO] Twitch IRC connected');
      expect(human).toMatch(/^\[[A-Z]{3}\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\]/);
      expect(human).not.toContain('secret');
      expect(json.scope).toBe('network');
      expect(json.event).toBe('twitch.connected');
      expect(json.token).toBe('[***]');
      expect(json.time).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    } finally {
      rmSync(logDir, { force: true, recursive: true });
    }
  });

  test('serializes errors, causes, circular metadata, and Unicode', async () => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'fbi-logger-errors-'));
    try {
      const logger = createLogger('system', { logDir, stderr: false, stdout: false });
      const circular: Record<string, unknown> = { label: 'коло' };
      circular.self = circular;
      const cause = new Error('root cause');
      const error = new Error('Помилка', { cause });
      logger.error({ event: 'test.failed', error, circular }, 'Structured failure');
      await logger.flush();

      const record = JSON.parse(readFileSync(path.join(logDir, 'system.jsonl'), 'utf8')) as Record<string, unknown>;
      expect(record.event).toBe('test.failed');
      expect(record.error).toMatchObject({ name: 'Error', message: 'Помилка' });
      expect(JSON.stringify(record)).toContain('root cause');
      expect(JSON.stringify(record)).toContain('коло');
    } finally {
      rmSync(logDir, { force: true, recursive: true });
    }
  });

  test('writes chat content only to the JSON audit destination', async () => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'fbi-audit-'));
    try {
      const logger = createChatAuditLogger({ logDir });
      logger.info({ direction: 'incoming', messageId: '1', text: 'hello' },
        'Incoming chat message received');
      await logger.flush();
      const record = JSON.parse(readFileSync(path.join(logDir, 'chat-audit.jsonl'), 'utf8')) as Record<string, unknown>;
      expect(record).toMatchObject({ scope: 'chat-audit', direction: 'incoming', text: 'hello' });
      expect((): string => readFileSync(path.join(logDir, 'chat-audit.log'), 'utf8')).toThrow();
    } finally {
      rmSync(logDir, { force: true, recursive: true });
    }
  });
});
