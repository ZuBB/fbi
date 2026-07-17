import { Client, type Channel } from '@tmi.js/chat';

export type TmiClient = InstanceType<typeof Client>;

export type MessageEvent = {
  channel: Channel;
  tags: Record<string, unknown>;
  message: { id: string; text: string };
  user: { login: string; display: string };
};

export type ChatterConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'authenticating'
  | 'joining'
  | 'ready'
  | 'degraded'
  | 'recovering'
  | 'stopping';
