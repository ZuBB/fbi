import type { Logger } from '../../shared/index.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { chatterConfig } from './chatter-config.js';
import type { TmiClient } from './chatter-types.js';
import { attachChatterClientListeners } from './connection/chatter-client-listeners.js';
import { createChatterConnectionController } from './connection/chatter-connection-controller.js';
import { createChatterRecoveryController } from './connection/chatter-recovery-controller.js';
import type { ChatTranscript } from './incoming/chat-transcript.js';
import { createIncomingMessageHandler } from './incoming/incoming-message-handler.js';
import { createEventLoopDriftMonitor } from './monitoring/event-loop-drift-monitor.js';
import { createChatterSender } from './sender/chatter-sender.js';

const INITIAL_CONNECT_DID_NOT_JOIN_CONFIGURED_CHANNEL_VALUE =
  'initial connect did not join configured channel';

type RuntimeDependencies = {
  createClient(): TmiClient;
  ensureCredential(): Promise<unknown>;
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
  private readonly disposers = new Map<TmiClient, () => void>();

  constructor(private readonly dependencies: RuntimeDependencies) {
    this.connection = createChatterConnectionController({
      now: (): number => dependencies.now(),
      logger: dependencies.connectionLogger,
    });

    this.incoming = createIncomingMessageHandler({
      queue: dependencies.queue,
      logger: dependencies.logger,
      senderUsername: chatterConfig.senderUsername,
      dedupeLimit: chatterConfig.incomingMessageDedupeLimit,
      transcript: dependencies.transcript,
      onInbound: (): void => this.connection.markInbound(),
    });

    this.recovery = this.createRecovery();
    this.sender = this.createSender();
    this.monitor = this.createMonitor();
  }

  async start(): Promise<void> {
    if (!(await this.dependencies.ensureCredential())) {
      this.dependencies.logger.error(
        'Twitch credential is missing; chatter cannot start',
      );
      return;
    }

    const client = this.createClient();
    this.connection.setClient(client);
    client.connect();

    if (!this.connection.isReady()) {
      this.recovery.armWatchdog(
        INITIAL_CONNECT_DID_NOT_JOIN_CONFIGURED_CHANNEL_VALUE,
      );
    }

    this.monitor.start();
    this.sender.start();
  }

  async stop(): Promise<void> {
    if (this.connection.isStopping()) return;

    this.connection.stop();
    this.recovery.stop();
    this.sender.stop();
    this.monitor.stop();

    const client = this.connection.getClient();
    this.connection.setClient(null);

    if (client) {
      this.disposeClient(client);
      client.close();
    }

    await this.incoming.stop();
  }

  private createClient = (): TmiClient => {
    const client = this.dependencies.createClient();
    const dispose = attachChatterClientListeners(client, {
      connection: this.connection,
      expectedChannelLogin: chatterConfig.expectedChannelLogin,
      logger: this.dependencies.logger,
      connectionLogger: this.dependencies.connectionLogger,
      handleMessage: this.incoming.handle,
      recover: this.recovery.recover,
      armWatchdog: this.recovery.armWatchdog,
      markRecoveryReady: this.recovery.markReady,
      wakeSender: this.sender.wake,
    });

    this.disposers.set(client, dispose);

    return client;
  };

  private disposeClient = (client: TmiClient): void => {
    this.disposers.get(client)?.();
    this.disposers.delete(client);
  };

  private createRecovery(): ReturnType<typeof createChatterRecoveryController> {
    return createChatterRecoveryController({
      connection: this.connection,
      createClient: this.createClient,
      disposeClient: this.disposeClient,
      logger: this.dependencies.logger,
      connectionLogger: this.dependencies.connectionLogger,
      setTimeout: this.dependencies.setTimeout,
      clearTimeout: this.dependencies.clearTimeout,
      watchdogMs: chatterConfig.reconnectWatchdogMs,
      restartDelayMs: chatterConfig.restartDelayMs,
    });
  }

  private createSender(): ReturnType<typeof createChatterSender> {
    return createChatterSender({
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
