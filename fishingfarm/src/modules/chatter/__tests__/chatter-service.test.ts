import { describe, expect, test } from 'bun:test';

import { Channel } from '@tmi.js/chat';

import { toIncomingIrcMessage } from '../chatter-service.js';

const createMessageEvent = (overrides: {
  channel?: Channel;
  id?: string;
  login?: string;
  message?: string;
  tags?: Record<string, unknown>;
} = {}) => ({
  channel: overrides.channel ?? new Channel('123', 'HomkasFishingBot'),
  message: {
    id: overrides.id ?? 'message-1',
    text: overrides.message ?? 'розвідка 🎣',
  },
  tags: overrides.tags ?? {
    id: overrides.id ?? 'message-1',
    'display-name': 'Viewer',
    'tmi-sent-ts': '1783738820000',
  },
  user: { login: overrides.login ?? 'viewer' },
});

describe('toIncomingIrcMessage', () => {
  test('preserves the existing incoming queue contract', () => {
    const event = createMessageEvent();

    expect(toIncomingIrcMessage(event)).toEqual({
      channel: '#homkasfishingbot',
      tags: event.tags,
      message: 'розвідка 🎣',
      self: false,
    });
  });

  test('passes the original raw tags object through unchanged', () => {
    const tags = { id: 'message-2', custom: { nested: true } };
    const event = createMessageEvent({ tags });

    expect(toIncomingIrcMessage(event).tags).toBe(tags);
  });

  test('recognizes sender messages case-insensitively', () => {
    const event = createMessageEvent({ login: 'GazDaZuBB' });

    expect(toIncomingIrcMessage(event).self).toBe(true);
  });
});
