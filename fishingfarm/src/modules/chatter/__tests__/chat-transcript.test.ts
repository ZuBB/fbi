import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { Channel } from '@tmi.js/chat';

import type { MessageEvent } from '../chatter-types.js';
import {
  ChatTranscript,
  formatTranscriptLine,
  getObservedAt,
} from '../incoming/chat-transcript.js';

const event = (overrides: Partial<MessageEvent> = {}): MessageEvent => ({
  channel: new Channel('1', 'channel'),
  tags: { tmiSentTs: String(Date.parse('2026-07-08T21:06:30.327Z')) },
  message: { id: 'one', text: 'дейлі' },
  user: { login: 'papagelu', display: 'Papagelu' },
  ...overrides,
});

describe('chat transcript', (): void => {
  test('formats observed Twitch time in Warsaw as one human-readable line', (): void => {
    const value = event({
      message: { id: 'one', text: 'first\r\nsecond' },
    });
    expect(formatTranscriptLine(value, getObservedAt(value))).toBe(
      '[JUL08T23:06:30.327] <papagelu>: first second\n',
    );
  });

  test('uses receipt time when Twitch does not provide a timestamp', (): void => {
    const value = event({ tags: {} });
    expect(
      getObservedAt(
        value,
        Date.parse('2026-07-08T21:06:30.327Z'),
      ).toISOString(),
    ).toBe('2026-07-08T21:06:30.327Z');
  });

  test('writes chat.log inside the run-specific Warsaw ISO-week directory', (): void => {
    const directory = mkdtempSync(path.join(tmpdir(), 'fbi-chat-transcript-'));
    try {
      new ChatTranscript(directory, Date.now, 'JUL08T22:00:00.000').write(
        event(),
      );
      const filename = path.join(
        directory,
        'logs-2026-W28-started-at-JUL08T22:00:00.000',
        'chat.log',
      );
      expect(readFileSync(filename, 'utf8')).toBe(
        '[JUL08T23:06:30.327] <papagelu>: дейлі\n',
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
