import { describe, expect, test } from 'bun:test';

import { Channel } from '@tmi.js/chat';
import { CommandTimeoutError, ConnectionClosedError } from '@tmi.js/chat';

import {
  isStaleMessage,
  toMessageJobData,
} from '../../processor/processor-ingress.js';
import { getSocketErrorMetadata } from '../connection/connection-diagnostics.js';
import { toChatterConnectionState } from '../decisions/connection-state.decision.js';
import { isCurrentSendAttempt } from '../decisions/current-send-attempt.decision.js';
import { shouldRecoverAfterSendFailure } from '../decisions/send-failure-recovery.decision.js';
import { toIncomingIrcMessage as mapIncomingIrcMessage } from '../incoming/incoming-message.mapper.js';
import { calculateTimerGap } from '../monitoring/timer-gap.js';

const createMessageEvent = (
  overrides: {
    channel?: Channel;
    id?: string;
    login?: string;
    display?: string;
    message?: string;
    tags?: Record<string, unknown>;
  } = {},
): {
  channel: Channel;
  message: { id: string; text: string };
  tags: Record<string, unknown>;
  user: { login: string; display: string };
} => ({
  channel: overrides.channel ?? new Channel('123', 'HomkasFishingBot'),
  message: {
    id: overrides.id ?? 'message-1',
    text: overrides.message ?? 'розвідка 🎣',
  },
  tags: overrides.tags ?? {
    id: overrides.id ?? 'message-1',
    tmiSentTs: '1783738820000',
  },
  user: {
    login: overrides.login ?? 'viewer',
    display: overrides.display ?? 'Viewer',
  },
});

const toIncomingIrcMessage = (
  event: ReturnType<typeof createMessageEvent>,
): ReturnType<typeof mapIncomingIrcMessage> =>
  mapIncomingIrcMessage(event, 'gazdazubb');

describe('isCurrentSendAttempt', (): void => {
  test('requires the same client, generation, and ready state', (): void => {
    const client = { connectionStatus: { generation: 4 } } as never;
    const other = { connectionStatus: { generation: 4 } } as never;
    expect(isCurrentSendAttempt(client, client, 4, true)).toBe(true);
    expect(isCurrentSendAttempt(client, other, 4, true)).toBe(false);
    expect(isCurrentSendAttempt(client, client, 3, true)).toBe(false);
    expect(isCurrentSendAttempt(client, client, 4, false)).toBe(false);
  });
});

describe('connection diagnostics', (): void => {
  test('reports wall-clock suspension gaps', (): void => {
    expect(calculateTimerGap(15_000, 15_000)).toBe(0);
    expect(calculateTimerGap(1_050_000, 15_000)).toBe(1_035_000);
  });

  test('extracts safe socket event fields without arbitrary payloads', (): void => {
    const event = Object.assign(new Event('error'), {
      message: 'connection ended',
      token: 'must-not-log',
    });
    expect(getSocketErrorMetadata(event)).toEqual({
      type: 'error',
      message: 'connection ended',
      errorName: undefined,
    });
    expect('token' in getSocketErrorMetadata(event)).toBe(false);
  });
});

describe('toIncomingIrcMessage', (): void => {
  test('preserves the existing incoming queue contract', (): void => {
    const event = createMessageEvent();

    expect(toIncomingIrcMessage(event)).toEqual({
      channel: '#homkasfishingbot',
      tags: {
        ...event.tags,
        id: 'message-1',
        'display-name': 'Viewer',
        'tmi-sent-ts': '1783738820000',
      },
      message: 'розвідка 🎣',
      self: false,
    });
  });

  test('keeps the send time when the library parses it into a number', (): void => {
    const event = createMessageEvent({ tags: { tmiSentTs: 1783738820000 } });

    expect(toIncomingIrcMessage(event).tags['tmi-sent-ts']).toBe(
      '1783738820000',
    );
    expect(toMessageJobData(toIncomingIrcMessage(event)).occuredAt).toBe(
      new Date(1783738820000).toISOString(),
    );
  });

  test('reads the send time of a job queued with only the numeric tag', (): void => {
    const job = toIncomingIrcMessage(createMessageEvent());
    const { 'tmi-sent-ts': _dropped, ...tags } = job.tags;

    expect(
      toMessageJobData({ ...job, tags: { ...tags, tmiSentTs: 1783738820000 } })
        .occuredAt,
    ).toBe(new Date(1783738820000).toISOString());
  });

  test('calls a message older than two days stale', (): void => {
    const sentAt = Date.parse('2026-12-01T12:00:00Z');
    const event = toMessageJobData(
      toIncomingIrcMessage(
        createMessageEvent({ tags: { tmiSentTs: String(sentAt) } }),
      ),
    );
    const day = 24 * 60 * 60 * 1000;

    expect(isStaleMessage(event, sentAt + 2 * day - 1)).toBe(false);
    expect(isStaleMessage(event, sentAt + 2 * day + 1)).toBe(true);
  });

  test('preserves raw tags while adding processor-compatible identity fields', (): void => {
    const tags = { id: 'message-2', custom: { nested: true } };
    const event = createMessageEvent({
      id: 'message-2',
      tags,
      display: 'Some Viewer',
    });

    expect(toIncomingIrcMessage(event).tags).toEqual({
      id: 'message-2',
      custom: { nested: true },
      'display-name': 'Some Viewer',
    });
  });

  test('recognizes sender messages case-insensitively', (): void => {
    const event = createMessageEvent({ login: 'GazDaZuBB' });

    expect(toIncomingIrcMessage(event).self).toBe(true);
  });

  test('provides the identity metadata consumed by processor ingress', (): void => {
    const incoming = toIncomingIrcMessage(
      createMessageEvent({
        id: 'message-3',
        login: 'viewer',
        display: 'Viewer Display',
      }),
    );

    expect(toMessageJobData(incoming)).toMatchObject({
      messageId: 'message-3',
      occuredAt: '2026-07-11T03:00:20.000Z',
      transformedEvent: { author: 'Viewer Display' },
    });
  });
});

describe('toChatterConnectionState', (): void => {
  test('requires expected channel membership before transport readiness is send-ready', (): void => {
    expect(toChatterConnectionState('ready', false)).toBe('joining');
    expect(toChatterConnectionState('ready', true)).toBe('ready');
  });

  test('maps transport lifecycle into application recovery states', (): void => {
    expect(toChatterConnectionState('connecting', false)).toBe('connecting');
    expect(toChatterConnectionState('authenticating', false)).toBe(
      'authenticating',
    );
    expect(toChatterConnectionState('joining', false)).toBe('joining');
    expect(toChatterConnectionState('reconnecting', true)).toBe('recovering');
    expect(toChatterConnectionState('disconnected', false)).toBe(
      'disconnected',
    );
  });
});

describe('shouldRecoverAfterSendFailure', (): void => {
  test('recovers on stale first timeout, repeated timeout, or connection close', (): void => {
    const timeout = new CommandTimeoutError('USERSTATE', '#channel', 1, 5000);
    expect(
      shouldRecoverAfterSendFailure(timeout, 1, 1000, 30_000, 25_000),
    ).toBe(true);
    expect(
      shouldRecoverAfterSendFailure(timeout, 2, 29_000, 30_000, 25_000),
    ).toBe(true);
    expect(
      shouldRecoverAfterSendFailure(
        new ConnectionClosedError(1006, 'lost', 1),
        0,
        29_000,
        30_000,
        25_000,
      ),
    ).toBe(true);
  });

  test('keeps a freshly healthy first timeout degraded without reconnecting', (): void => {
    const timeout = new CommandTimeoutError('USERSTATE', '#channel', 1, 5000);
    expect(
      shouldRecoverAfterSendFailure(timeout, 1, 29_000, 30_000, 25_000),
    ).toBe(false);
    expect(
      shouldRecoverAfterSendFailure(
        new Error('validation'),
        3,
        0,
        30_000,
        25_000,
      ),
    ).toBe(false);
  });
});
