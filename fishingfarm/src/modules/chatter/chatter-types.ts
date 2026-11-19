import { Client, type Channel } from '@tmi.js/chat';

export type TmiClient = InstanceType<typeof Client>;

export type MessageEvent = {
  channel: Channel;
  tags: Record<string, unknown>;
  message: { id: string; text: string };
  user: { login: string; display: string };
};

// The parts of tmi's moderation event (CLEARCHAT, CLEARMSG) that are read.
export type ModerationEvent =
  | {
      type: 'timeout';
      user: { id?: string; login: string };
      duration: number;
      timestamp: number;
    }
  | { type: 'ban'; user: { id?: string; login: string }; timestamp: number }
  | { type: 'clearChat' | 'deleteMessage' };

export type ChatterConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'authenticating'
  | 'joining'
  | 'ready'
  | 'degraded'
  | 'recovering'
  | 'stopping';

// A Twitch timeout or ban in the channel, for any account.
export type ChannelModeration = {
  kind: 'timeout' | 'ban';
  login: string;
  userId: string | null;
  // Null for a ban.
  durationSeconds: number | null;
  occurredAtMs: number;
};
