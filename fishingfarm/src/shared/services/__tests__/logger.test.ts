import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getLogger } from '@logtape/logtape';
import {
  initializeLogging,
  isStandardOutputLevel,
  shutdownLogging,
} from '../logger.js';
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

describe('console log routing', () => {
  test('keeps error and fatal records off stdout', () => {
    expect(isStandardOutputLevel('warning')).toBe(true);
    expect(isStandardOutputLevel('error')).toBe(false);
    expect(isStandardOutputLevel('fatal')).toBe(false);
  });
});

const readScope = (dir: string, scope: string, extension: 'log' | 'jsonl'): string => {
  const weekDir = readdirSync(dir).find((entry): boolean => entry.startsWith('logs-'));
  if (!weekDir) throw new Error('Missing weekly log directory');
  return readFileSync(path.join(dir, weekDir, `${scope}.${extension}`), 'utf8');
};

describe('LogTape destinations', () => {
  test('writes equivalent human and JSON records with safe timestamps and masking', async () => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'fbi-logger-'));
    try {
      await initializeLogging({ logDir, console: false });
      const logger = getLogger(['fishingfarm', 'network']);
      logger.info('Twitch IRC connected', { event: 'twitch.connected', token: 'secret', channel: 'game' });
      await shutdownLogging();

      const human = readScope(logDir, 'fishingfarm', 'log');
      const json = JSON.parse(readScope(logDir, 'fishingfarm', 'jsonl')) as Record<string, unknown>;
      expect(human).toContain('[network] [INFO] Twitch IRC connected');
      expect(human).toMatch(/^\[[A-Z]{3}\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\]/);
      expect(human).not.toContain('secret');
      expect(json.logger).toBe('network');
      expect(json.event).toBe('twitch.connected');
      expect(json.token).toBe('[***]');
      expect(json['@timestamp']).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    } finally {
      rmSync(logDir, { force: true, recursive: true });
    }
  });

  test('serializes errors, causes, circular metadata, and Unicode', async () => {
    const logDir = mkdtempSync(path.join(tmpdir(), 'fbi-logger-errors-'));
    try {
      await initializeLogging({ logDir, console: false });
      const logger = getLogger(['fishingfarm', 'system']);
      const circular: Record<string, unknown> = { label: 'коло' };
      circular.self = circular;
      const cause = new Error('root cause');
      const error = new Error('Помилка', { cause });
      logger.error('Structured failure', { event: 'test.failed', error, circular });
      await shutdownLogging();

      const record = JSON.parse(readScope(logDir, 'fishingfarm', 'jsonl')) as Record<string, unknown>;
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
      await initializeLogging({ logDir, console: false });
      const logger = getLogger(['fishingfarm', 'chat-audit']);
      logger.info('Incoming chat message received', { direction: 'incoming', messageId: '1', text: 'hello' });
      await shutdownLogging();
      const record = JSON.parse(readScope(logDir, 'chat-audit', 'jsonl')) as Record<string, unknown>;
      expect(record).toMatchObject({ logger: 'chat-audit', direction: 'incoming', text: 'hello' });
      const weekDir = readdirSync(logDir).find((entry): boolean => entry.startsWith('logs-'));
      expect(weekDir).toBeDefined();
      expect(readdirSync(path.join(logDir, weekDir!))).not.toContain('chat-audit.log');
    } finally {
      rmSync(logDir, { force: true, recursive: true });
    }
  });
});
