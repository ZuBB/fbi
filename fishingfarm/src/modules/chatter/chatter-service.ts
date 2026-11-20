import { Client } from '@tmi.js/chat';

import {
  PlayersRepository,
  TwitchTimeoutsRepository,
  type Player,
} from '../../infra/db/index.js';
import { createChatterIncomingQueue } from '../../infra/queue/chat-queues.js';
import { runtimeConfig, type ServiceDependencies } from '../../shared/index.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { isReauthRequired } from '../token-manager/twitch-token-errors.js';
import type { TwitchTokenService } from '../token-manager/twitch-token-service.js';
import { chatterConfig } from './chatter-config.js';
import { ChatterRuntime } from './chatter-runtime.js';
import type { TmiClient } from './chatter-types.js';
import type { ChatterCredentials } from './connection/chatter-credential-guard.js';
import { ChatTranscript } from './incoming/chat-transcript.js';

type IncomingQueue = ReturnType<typeof createChatterIncomingQueue>;
type TokenProvider = Pick<
  TwitchTokenService,
  'account' | 'ensureFreshCredential' | 'getCredential' | 'markNeedsReauth'
>;

type ChatterServiceDependencies = {
  createClient(options: ConstructorParameters<typeof Client>[0]): TmiClient;
  createIncomingQueue(): IncomingQueue;
  createTranscript(): ChatTranscript;
  now(): number;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  setInterval: typeof globalThis.setInterval;
  clearInterval: typeof globalThis.clearInterval;
};

type CreateOptions = Omit<ServiceDependencies, 'db'> & {
  player: Player;
  scheduler: MessageScheduler;
  tokens: TokenProvider;
};

const productionDependencies = (): ChatterServiceDependencies => ({
  createClient: (options): Client => new Client(options),
  createIncomingQueue: createChatterIncomingQueue,
  createTranscript: (): ChatTranscript =>
    new ChatTranscript(runtimeConfig.logs.dir),
  now: Date.now,
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
});

// Only the main player's connection forwards chat, so the others need no queue.
const unusedQueue: IncomingQueue = {
  add: async (): Promise<never> => {
    throw new Error('Only the main player connection enqueues chat');
  },
  close: async (): Promise<void> => {},
} as unknown as IncomingQueue;

// A thrown token error makes the chat library reconnect in a loop. A revoked
// token gets a terminal login failure instead, which suspends chat.
const readAccessToken = async (tokens: TokenProvider): Promise<string> => {
  try {
    return (await tokens.ensureFreshCredential()).access_token;
  } catch (error) {
    if (!isReauthRequired(error)) throw error;
    const stored = await tokens.getCredential();
    if (!stored) throw error;
    return stored.access_token;
  }
};

const toCredentials = (tokens: TokenProvider): ChatterCredentials => ({
  ensure: (): Promise<unknown> => tokens.ensureFreshCredential(),
  refresh: (): Promise<unknown> =>
    tokens.ensureFreshCredential({ force: true }),
  markNeedsReauth: (reason: string): Promise<void> =>
    tokens.markNeedsReauth(reason),
  isReauthRequired,
});

export function createChatterService(
  options: CreateOptions,
  overrides: Partial<ChatterServiceDependencies> = {},
): { start(): Promise<void>; stop(): Promise<void> } {
  const { logger, player, scheduler, tokens } = options;
  const dependencies = { ...productionDependencies(), ...overrides };
  const twitchTimeouts = new TwitchTimeoutsRepository(scheduler.db);
  const players = new PlayersRepository(scheduler.db);

  return new ChatterRuntime({
    login: player.login,
    playerId: player.id,
    readsChat: player.isMain,
    createClient: (): TmiClient =>
      dependencies.createClient({
        token: (): Promise<string> => readAccessToken(tokens),
        channels: chatterConfig.channels,
        commandTimeoutMinMs: chatterConfig.confirmationTimeoutMs,
      }),
    credentials: toCredentials(tokens),
    queue: player.isMain ? dependencies.createIncomingQueue() : unusedQueue,
    now: dependencies.now,
    scheduler,
    recordModeration: (timeout): boolean => twitchTimeouts.record(timeout),
    findPlayerId: (login): string | null =>
      players.findByLogin(login)?.id ?? null,
    logger,
    connectionLogger: logger,
    transcript: dependencies.createTranscript(),
    setTimeout: dependencies.setTimeout,
    clearTimeout: dependencies.clearTimeout,
    setInterval: dependencies.setInterval,
    clearInterval: dependencies.clearInterval,
  });
}
