import { Client } from '@tmi.js/chat';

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
  const { logger, scheduler, tokens } = options;
  const dependencies = { ...productionDependencies(), ...overrides };

  return new ChatterRuntime({
    login: tokens.account.login,
    createClient: (): TmiClient =>
      dependencies.createClient({
        token: (): Promise<string> => readAccessToken(tokens),
        channels: chatterConfig.channels,
      }),
    credentials: toCredentials(tokens),
    queue: dependencies.createIncomingQueue(),
    now: dependencies.now,
    scheduler,
    logger,
    connectionLogger: logger,
    transcript: dependencies.createTranscript(),
    setTimeout: dependencies.setTimeout,
    clearTimeout: dependencies.clearTimeout,
    setInterval: dependencies.setInterval,
    clearInterval: dependencies.clearInterval,
  });
}
