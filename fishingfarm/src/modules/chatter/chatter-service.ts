import { Client } from '@tmi.js/chat';

import { AuthCredentialsRepository, BuffsRepository } from '../../infra/db/index.js';
import { createChatterIncomingQueue } from '../../infra/queue/chat-queues.js';
import type { LoggerInstance, ServiceDependencies } from '../../shared/index.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { TwitchTokenService } from '../token-manager/twitch-token-service.js';
import { chatterConfig } from './chatter-config.js';
import { ChatterRuntime } from './chatter-runtime.js';
import type { TmiClient } from './chatter-types.js';

type IncomingQueue = ReturnType<typeof createChatterIncomingQueue>;
type TokenProvider = Pick<TwitchTokenService, 'ensureFreshCredential'>;

type ChatterServiceDependencies = {
  createClient(options: ConstructorParameters<typeof Client>[0]): TmiClient;
  createIncomingQueue(): IncomingQueue;
  createTokenProvider(): TokenProvider;
  now(): number;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  setInterval: typeof globalThis.setInterval;
  clearInterval: typeof globalThis.clearInterval;
};

type CreateOptions = ServiceDependencies & {
  scheduler: MessageScheduler;
  connectionLogger?: LoggerInstance;
  messageLogger?: LoggerInstance;
};

const productionDependencies = (
  repository: AuthCredentialsRepository,
  logger: LoggerInstance,
): ChatterServiceDependencies => ({
  createClient: (options): Client => new Client(options),
  createIncomingQueue: createChatterIncomingQueue,
  createTokenProvider: (): TwitchTokenService => new TwitchTokenService({ repository, logger }),
  now: Date.now, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval,
});

export function createChatterService(
  options: CreateOptions,
  overrides: Partial<ChatterServiceDependencies> = {},
): { start(): Promise<void>; stop(): Promise<void> } {
  const { db, logger, connectionLogger = logger, messageLogger = logger, scheduler } = options;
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
    buffsRepository: new BuffsRepository(db),
    now: dependencies.now,
    scheduler,
    logger,
    connectionLogger,
    messageLogger,
    setTimeout: dependencies.setTimeout,
    clearTimeout: dependencies.clearTimeout,
    setInterval: dependencies.setInterval,
    clearInterval: dependencies.clearInterval,
  });
}
