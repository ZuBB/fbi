import {
  MILLISECONDS_PER_MINUTE,
  MINUTES_PER_HOUR,
} from '../../shared/constants/time.js';
import type { Logger } from '../../shared/index.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { chatterConfig } from './chatter-config.js';
import type { TmiClient } from './chatter-types.js';
import { attachChatterClientListeners } from './connection/chatter-client-listeners.js';
import { createChatterConnectionController } from './connection/chatter-connection-controller.js';
import {
  ChatterCredentialGuard,
  type ChatterCredentials,
} from './connection/chatter-credential-guard.js';
import { createChatterRecoveryController } from './connection/chatter-recovery-controller.js';
import { retireClient } from './connection/retire-client.js';
import type { ChatTranscript } from './incoming/chat-transcript.js';
import { createIncomingMessageHandler } from './incoming/incoming-message-handler.js';
import { createEventLoopDriftMonitor } from './monitoring/event-loop-drift-monitor.js';
import { createChatterSender } from './sender/chatter-sender.js';

const INITIAL_CONNECT_DID_NOT_JOIN_CONFIGURED_CHANNEL_VALUE =
  'initial connect did not join configured channel';
const TWITCH_REFUSAL_PAUSE = 'twitch-refusal';
const REFUSAL_PAUSE_MS = MILLISECONDS_PER_MINUTE * MINUTES_PER_HOUR;

type RuntimeDependencies = {
  // The account this connection logs in as, and the player it sends for.
  login: string;
  playerId: string;
  // Only the main player's connection forwards chat to the processor.
  readsChat: boolean;
  createClient(): TmiClient;
  credentials: ChatterCredentials;
  queue: Parameters<typeof createIncomingMessageHandler>[0]['queue'];
  scheduler: MessageScheduler;
  logger: Logger;
  connectionLogger: Logger;
  transcript: ChatTranscript;
  now(): number;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  setInterval: typeof globalThis.setInterval;
  clearInterval: typeof globalThis.clearInterval;
};

export class ChatterRuntime {
  private readonly connection;
  private readonly incoming;
  private readonly recovery;
  private readonly sender;
  private readonly monitor;
  private readonly credentialGuard;
  private readonly disposers = new Map<TmiClient, () => void>();

  constructor(private readonly dependencies: RuntimeDependencies) {
    this.connection = createChatterConnectionController({
      now: (): number => dependencies.now(),
      logger: dependencies.connectionLogger,
    });

    this.incoming = createIncomingMessageHandler({
      readsChat: dependencies.readsChat,
      queue: dependencies.queue,
      logger: dependencies.logger,
      senderUsername: dependencies.login,
      dedupeLimit: chatterConfig.incomingMessageDedupeLimit,
      transcript: dependencies.transcript,
      onInbound: (): void => this.connection.markInbound(),
    });

    this.recovery = this.createRecovery();
    this.sender = this.createSender();
    this.monitor = this.createMonitor();
    this.credentialGuard = this.createCredentialGuard();
  }

  // Without a usable credential chat stays suspended and retries quietly
  // instead of failing the runtime.
  async start(): Promise<void> {
    await this.credentialGuard.connectWhenReady();
    this.monitor.start();
    this.sender.start();
  }

  async stop(): Promise<void> {
    if (this.connection.isStopping()) return;

    this.connection.stop();
    this.credentialGuard.stop();
    this.recovery.stop();
    this.sender.stop();
    this.monitor.stop();
    this.closeClient();

    await this.incoming.stop();
  }

  private connectClient = (): void => {
    this.recovery.startClient(
      INITIAL_CONNECT_DID_NOT_JOIN_CONFIGURED_CHANNEL_VALUE,
    );
  };

  private closeClient = (): void => {
    const client = this.connection.getClient();
    this.connection.setClient(null);

    if (client) this.retire(client);
  };

  private createClient = (): TmiClient => {
    const client = this.dependencies.createClient();
    const dispose = attachChatterClientListeners(client, {
      connection: this.connection,
      expectedChannelLogin: chatterConfig.expectedChannelLogin,
      logger: this.dependencies.logger,
      connectionLogger: this.dependencies.connectionLogger,
      handleMessage: this.incoming.handle,
      recover: this.recovery.recover,
      handleAuthenticationError: (error): boolean =>
        this.credentialGuard.handleAuthenticationError(error),
      armWatchdog: this.recovery.armWatchdog,
      handleRefusal: this.handleRefusal,
      reportNotice: this.reportNotice,
      markRecoveryReady: this.recovery.markReady,
      wakeSender: this.sender.wake,
    });

    this.disposers.set(client, dispose);

    return client;
  };

  // The player stops sending for a while; other players are unaffected.
  // Twitch keeps refusing until the cause is fixed, so this repeats hourly.
  private handleRefusal = (reason: string, message: string): void => {
    const { logger, playerId, scheduler } = this.dependencies;
    const until = new Date(this.dependencies.now() + REFUSAL_PAUSE_MS);
    logger.error(
      `Twitch refused messages from ${playerId}: ${reason} (${message}); pausing it for an hour`,
    );
    void scheduler
      .pauseAllUntil(TWITCH_REFUSAL_PAUSE, until, playerId)
      .catch((error: unknown): void =>
        logger.error('Failed to pause a refused player', { error }),
      );
  };

  private reportNotice = (reason: string, message: string): void => {
    const { logger, playerId } = this.dependencies;
    logger.warn(`Twitch notice to ${playerId}: ${reason} (${message})`);
  };

  private retire = (client: TmiClient): void => {
    this.disposers.get(client)?.();
    this.disposers.delete(client);
    retireClient(client);
  };

  private createRecovery(): ReturnType<typeof createChatterRecoveryController> {
    return createChatterRecoveryController({
      connection: this.connection,
      createClient: this.createClient,
      retireClient: this.retire,
      logger: this.dependencies.logger,
      connectionLogger: this.dependencies.connectionLogger,
      setTimeout: this.dependencies.setTimeout,
      clearTimeout: this.dependencies.clearTimeout,
      watchdogMs: chatterConfig.reconnectWatchdogMs,
      restartDelayMs: chatterConfig.restartDelayMs,
      restartMaxDelayMs: chatterConfig.restartMaxDelayMs,
    });
  }

  private createCredentialGuard(): ChatterCredentialGuard {
    return new ChatterCredentialGuard({
      connection: this.connection,
      credentials: this.dependencies.credentials,
      connectClient: this.connectClient,
      closeClient: this.closeClient,
      recover: this.recovery.recover,
      stopRecovery: (): void => this.recovery.stop(),
      logger: this.dependencies.logger,
      now: (): number => this.dependencies.now(),
      setTimeout: this.dependencies.setTimeout,
      clearTimeout: this.dependencies.clearTimeout,
      retryMs: chatterConfig.credentialRetryMs,
    });
  }

  private createSender(): ReturnType<typeof createChatterSender> {
    return createChatterSender({
      playerId: this.dependencies.playerId,
      scheduler: this.dependencies.scheduler,
      connection: this.connection,
      logger: this.dependencies.logger,
      now: (): number => this.dependencies.now(),
      setTimeout: this.dependencies.setTimeout,
      clearTimeout: this.dependencies.clearTimeout,
      recover: this.recovery.recover,
    });
  }

  private createMonitor(): ReturnType<typeof createEventLoopDriftMonitor> {
    return createEventLoopDriftMonitor({
      intervalMs: chatterConfig.driftIntervalMs,
      warningMs: chatterConfig.driftWarningMs,
      now: (): number => this.dependencies.now(),
      performanceNow: performance.now.bind(performance),
      setInterval: this.dependencies.setInterval,
      clearInterval: this.dependencies.clearInterval,
      logger: this.dependencies.connectionLogger,
      getConnection: (): ReturnType<typeof this.connection.getSnapshot> =>
        this.connection.getSnapshot(),
    });
  }
}
