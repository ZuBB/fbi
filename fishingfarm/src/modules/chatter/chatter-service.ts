import { Client } from '@tmi.js/chat';

import { AuthCredentialsRepository } from '../../infra/db/index.js';
import { createChatterIncomingQueue } from '../../infra/queue/chat-queues.js';
import { runtimeConfig, type Logger, type ServiceDependencies } from '../../shared/index.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { TwitchTokenService } from '../token-manager/twitch-token-service.js';
import { chatterConfig } from './chatter-config.js';
import { ChatterRuntime } from './chatter-runtime.js';
import { ChatTranscript } from './incoming/chat-transcript.js';
import type { TmiClient } from './chatter-types.js';

type IncomingQueue = ReturnType<typeof createChatterIncomingQueue>;
type TokenProvider = Pick<TwitchTokenService, 'ensureFreshCredential'>;

type ChatterServiceDependencies = {
  createClient(options: ConstructorParameters<typeof Client>[0]): TmiClient;
  createIncomingQueue(): IncomingQueue;
  createTokenProvider(): TokenProvider;
  createTranscript(): ChatTranscript;
  now(): number;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  setInterval: typeof globalThis.setInterval;
  clearInterval: typeof globalThis.clearInterval;
};

type CreateOptions = ServiceDependencies & {
  scheduler: MessageScheduler;
  connectionLogger?: Logger;
  auditLogger: Logger;
};

const productionDependencies = (
  repository: AuthCredentialsRepository,
  logger: Logger,
): ChatterServiceDependencies => ({
  createClient: (options): Client => new Client(options),
  createIncomingQueue: createChatterIncomingQueue,
  createTokenProvider: (): TwitchTokenService => new TwitchTokenService({ repository, logger }),
  createTranscript: (): ChatTranscript => new ChatTranscript(runtimeConfig.logs.dir),
  now: Date.now, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval,
});

export function createChatterService(
  options: CreateOptions,
  overrides: Partial<ChatterServiceDependencies> = {},
): { start(): Promise<void>; stop(): Promise<void> } {
  const { db, logger, connectionLogger = logger, auditLogger, scheduler } = options;
  const repository = new AuthCredentialsRepository(db);
  const dependencies = { ...productionDependencies(repository, logger), ...overrides };
  const tokenProvider = dependencies.createTokenProvider();

  return new ChatterRuntime({
    createClient: (): TmiClient => dependencies.createClient({
      token: async (): Promise<string> => (await tokenProvider.ensureFreshCredential()).access_token,
      channels: chatterConfig.channels,
    }),
    ensureCredential: tokenProvider.ensureFreshCredential.bind(tokenProvider),
    queue: dependencies.createIncomingQueue(),
    now: dependencies.now,
    scheduler,
    logger,
    connectionLogger,
    auditLogger,
    transcript: dependencies.createTranscript(),
    setTimeout: dependencies.setTimeout,
    clearTimeout: dependencies.clearTimeout,
    setInterval: dependencies.setInterval,
    clearInterval: dependencies.clearInterval,
  });
}
