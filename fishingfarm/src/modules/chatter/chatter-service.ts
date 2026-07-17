import {
  AuthenticationError,
  Client,
  CommandTimeoutError,
  ConnectionClosedError,
  type Channel,
} from '@tmi.js/chat';

import {
  createChatterIncomingQueue,
} from '../../infra/queue/chat-queues.js';
import { AuthCredentialsRepository, BuffsRepository } from '../../infra/db/index.js';
import {
  BoundedIdSet,
  runtimeConfig,
  type LoggerInstance,
  type ServiceDependencies,
} from '../../shared/index.js';
import { TwitchTokenService } from '../token-manager/twitch-token-service.js';
import type { MessageScheduler } from '../scheduler/index.js';
import type { IncomingIrcMessageJobData } from '../../shared/protocol/chatter.js';

const INCOMING_MESSAGE_DEDUPE_LIMIT = 2000;
const IRC_RECONNECT_WATCHDOG_MS = 60_000;
const IRC_RESTART_BASE_DELAY_MS = 1_000;
const EVENT_LOOP_DRIFT_INTERVAL_MS = 15_000;
const EVENT_LOOP_DRIFT_WARN_MS = 5_000;

const username = runtimeConfig.chatter.senderUsername;
const channels = [runtimeConfig.chatter.channelUsername];
const expectedChannelLogin = runtimeConfig.chatter.channelUsername.toLowerCase();

type TmiClient = InstanceType<typeof Client>;
type IncomingQueue = ReturnType<typeof createChatterIncomingQueue>;
type TokenProvider = Pick<TwitchTokenService, 'ensureFreshCredential'>;

export type ChatterServiceDependencies = {
  createClient(options: ConstructorParameters<typeof Client>[0]): TmiClient;
  createIncomingQueue(): IncomingQueue;
  createTokenProvider(): TokenProvider;
  now(): number;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  setInterval: typeof globalThis.setInterval;
  clearInterval: typeof globalThis.clearInterval;
};
type MessageEvent = {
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

export const toChatterConnectionState = (
  transportState: TmiClient['state'],
  joinedExpectedChannel: boolean,
): ChatterConnectionState => {
  if (transportState === 'ready') return joinedExpectedChannel ? 'ready' : 'joining';
  if (transportState === 'reconnecting') return 'recovering';
  if (transportState === 'connecting') return 'connecting';
  if (transportState === 'authenticating' || transportState === 'connected') return 'authenticating';
  if (transportState === 'joining') return 'joining';
  return 'disconnected';
};

export const shouldRecoverAfterSendFailure = (
  error: unknown,
  consecutiveTimeouts: number,
  lastActivityAt: number | undefined,
  now: number,
  keepaliveWindowMs: number,
): boolean => error instanceof ConnectionClosedError
  || (error instanceof CommandTimeoutError
    && (consecutiveTimeouts >= 2
      || lastActivityAt === undefined
      || now - lastActivityAt > keepaliveWindowMs));

export const isCurrentSendAttempt = (
  capturedClient: TmiClient,
  currentClient: TmiClient | null,
  capturedGeneration: number,
  ready: boolean,
): boolean => capturedClient === currentClient
  && capturedClient.connectionStatus.generation === capturedGeneration
  && ready;

export const getSocketErrorMetadata = (event: Event): { type: string; message: string | undefined; errorName: string | undefined; } => ({
  type: event.type,
  message: 'message' in event && typeof event.message === 'string' ? event.message : undefined,
  errorName: 'error' in event && event.error instanceof Error ? event.error.name : undefined,
});

export const calculateTimerGap = (elapsedMs: number, intervalMs: number): number =>
  Math.max(0, elapsedMs - intervalMs);

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const disconnectClient = (client: TmiClient): void => {
  client.close();
};

export const toIncomingIrcMessage = (event: MessageEvent): IncomingIrcMessageJobData => {
  const sentAt = event.tags.tmiSentTs;

  return {
    channel: event.channel.toString(),
    tags: {
      ...event.tags,
      // Keep the queue payload compatible with the transport-agnostic processor ingress.
      id: event.message.id,
      'display-name': event.user.display,
      ...(typeof sentAt === 'string' ? { 'tmi-sent-ts': sentAt } : {}),
    },
    message: event.message.text,
    self: event.user.login.toLowerCase() === username.toLowerCase(),
  };
};

export function createChatterService({
  db,
  logger,
  connectionLogger = logger,
  messageLogger = logger,
  scheduler,
}: ServiceDependencies & {
  scheduler: MessageScheduler;
  connectionLogger?: LoggerInstance;
  messageLogger?: LoggerInstance;
}, overrides: Partial<ChatterServiceDependencies> = {}): { start(): Promise<void>; stop(): Promise<void>; } {
  const repository = new AuthCredentialsRepository(db);
  const buffsRepository = new BuffsRepository(db);
  const dependencies: ChatterServiceDependencies = {
    createClient: (options): Client => new Client(options),
    createIncomingQueue: createChatterIncomingQueue,
    createTokenProvider: (): TwitchTokenService => new TwitchTokenService({ repository, logger }),
    now: Date.now,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    ...overrides,
  };
  const incomingQueue = dependencies.createIncomingQueue();
  const tokenService = dependencies.createTokenProvider();
  let client: TmiClient | null = null;
  let connectionState: ChatterConnectionState = 'disconnected';
  let activeGeneration = 0;
  let joinedExpectedChannel = false;
  let lastInboundAt: number | null = null;
  let lastPongAt: number | null = null;
  let consecutiveAcknowledgementFailures = 0;
  let stopping = false;
  let reconnectWatchdog: ReturnType<typeof setTimeout> | null = null;
  let replacementRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let senderTimer: ReturnType<typeof setTimeout> | null = null;
  let eventLoopDriftTimer: ReturnType<typeof setInterval> | null = null;
  let senderRunning = false;
  let recoveryPromise: Promise<void> | null = null;
  let recoveryStartedAt: number | null = null;
  let recoveryReason: string | null = null;
  let recoveryEpisode = 0;
  let stateChangedAt = dependencies.now();
  const seenIncomingMessageIds = new BoundedIdSet(INCOMING_MESSAGE_DEDUPE_LIMIT);

  const setConnectionState = (state: ChatterConnectionState): void => {
    if (connectionState === state) return;
    const previous = connectionState;
    const changedAt = dependencies.now();
    connectionState = state;
    connectionLogger.info('Twitch IRC application state changed', {
      previous,
      current: state,
      previousDurationMs: Math.max(0, changedAt - stateChangedAt),
      generation: activeGeneration,
      transportState: client?.connectionStatus.state,
      recoveryStartedAt,
      recoveryReason,
    });
    stateChangedAt = changedAt;
  };

  const isReady = (): boolean => connectionState === 'ready' && joinedExpectedChannel;

  const clearReconnectWatchdog = (): void => {
    if (reconnectWatchdog) {
      dependencies.clearTimeout(reconnectWatchdog);
      reconnectWatchdog = null;
    }
  };

  const clearRestartTimer = (): void => {
    if (replacementRetryTimer) {
      dependencies.clearTimeout(replacementRetryTimer);
      replacementRetryTimer = null;
    }
  };

  const startEventLoopDriftMonitor = (): void => {
    let expectedAt = performance.now() + EVENT_LOOP_DRIFT_INTERVAL_MS;
    let previousWallAt = dependencies.now();
    eventLoopDriftTimer = dependencies.setInterval((): void => {
      const now = performance.now();
      const driftMs = Math.max(0, now - expectedAt);
      const wallNow = dependencies.now();
      const wallGapMs = calculateTimerGap(wallNow - previousWallAt, EVENT_LOOP_DRIFT_INTERVAL_MS);
      expectedAt = now + EVENT_LOOP_DRIFT_INTERVAL_MS;
      previousWallAt = wallNow;

      if (driftMs >= EVENT_LOOP_DRIFT_WARN_MS || wallGapMs >= EVENT_LOOP_DRIFT_WARN_MS) {
        connectionLogger.warn('Runtime timer gap detected', {
          driftMs: Math.round(driftMs),
          wallGapMs: Math.round(wallGapMs),
          connectionState,
          generation: activeGeneration,
        });
      }
    }, EVENT_LOOP_DRIFT_INTERVAL_MS);
  };

  const scheduleSender = (delayMs = 0): void => {
    if (stopping) return;
    if (senderTimer) dependencies.clearTimeout(senderTimer);
    senderTimer = dependencies.setTimeout((): void => {
      senderTimer = null;
      void runSender();
    }, Math.max(0, delayMs));
  };

  // oxlint-disable-next-line complexity
  const runSender = async (): Promise<void> => {
    if (stopping || senderRunning) return;
    if (!client || !isReady()) {
      scheduleSender(250);
      return;
    }
    const waitMs = scheduler.millisecondsUntilNextAttempt();
    if (waitMs > 0) {
      scheduleSender(waitMs);
      return;
    }
    senderRunning = true;
    const sendingClient = client;
    const sendingGeneration = sendingClient.connectionStatus.generation;
    let nextDelayMs: number | null = null;
    try {
      const message = await scheduler.claimNext();
      if (!message) {
        const timedDelay = scheduler.nextTimedDelayMs();
        nextDelayMs = scheduler.getPauseState().length > 0
          ? 250
          : Math.min(timedDelay ?? 250, 250);
        return;
      }
      try {
        if (!isCurrentSendAttempt(
          sendingClient,
          client,
          sendingGeneration,
          isReady(),
        )) {
          scheduler.releaseClaim(message, 'connection changed before transmission');
          return;
        }
        if (!message.skipCommandSending) {
          messageLogger.info('Outgoing chat message attempted', {
            direction: 'outgoing',
            channel: message.channel,
            messageId: message.id,
            text: message.message,
            generation: sendingGeneration,
            delivery: 'attempted',
          });
          await sendingClient.say(message.channel, message.message);
        }
        if (!isCurrentSendAttempt(
          sendingClient,
          client,
          sendingGeneration,
          isReady(),
        )) {
          scheduler.markDeliveryUnknown(message, 'connection changed before acknowledgement');
          return;
        }
        scheduler.markSent(message);
        if (message.message.trim().replace(/^!/, '').toLowerCase() === 'повернутись') {
          buffsRepository.endLocation(new Date(dependencies.now()).toISOString());
        }
        messageLogger.info('Outgoing chat message acknowledged', {
          direction: 'outgoing',
          channel: message.channel,
          messageId: message.id,
          text: message.message,
          generation: sendingGeneration,
          delivery: 'acknowledged',
        });
        consecutiveAcknowledgementFailures = 0;
      } catch (error) {
        if (error instanceof CommandTimeoutError) {
          consecutiveAcknowledgementFailures++;
          setConnectionState('degraded');
          const status = sendingClient.connectionStatus;
          const lastActivity = Math.max(
            status.lastInboundAt ?? 0,
            status.lastPongReceivedAt ?? 0,
            lastInboundAt ?? 0,
            lastPongAt ?? 0,
          ) || undefined;
          const keepaliveWindowMs = (
            sendingClient.keepalive.pingIntervalSeconds
              + sendingClient.keepalive.pingTimeoutSeconds
          ) * 1000;
          if (shouldRecoverAfterSendFailure(
            error,
            consecutiveAcknowledgementFailures,
            lastActivity,
            dependencies.now(),
            keepaliveWindowMs,
          )) void recover(getErrorMessage(error));
        } else if (error instanceof ConnectionClosedError) {
          setConnectionState('recovering');
          void recover(getErrorMessage(error));
        }
        if (error instanceof CommandTimeoutError || error instanceof ConnectionClosedError) {
          scheduler.markDeliveryUnknown(message, getErrorMessage(error));
          messageLogger.warn('Outgoing chat message delivery unknown', {
            direction: 'outgoing',
            channel: message.channel,
            messageId: message.id,
            text: message.message,
            generation: sendingGeneration,
            delivery: 'delivery_unknown',
            error: getErrorMessage(error),
          });
        } else {
          scheduler.markFailed(message, getErrorMessage(error));
          messageLogger.error('Outgoing chat message failed', {
            direction: 'outgoing',
            channel: message.channel,
            messageId: message.id,
            text: message.message,
            generation: sendingGeneration,
            delivery: 'failed',
            error: getErrorMessage(error),
          });
        }
        logger.error('Failed to send scheduled outgoing message', {
          id: message.id,
          message: getErrorMessage(error),
        });
      }
    } finally {
      senderRunning = false;
      scheduleSender(nextDelayMs ?? Math.max(10, scheduler.millisecondsUntilNextAttempt()));
    }
  };

  const unsubscribeScheduler = scheduler.onChange((): void => scheduleSender());

  const scheduleRestart = (reason: string): void => {
    if (stopping || replacementRetryTimer) {
      return;
    }
    connectionLogger.warn('Scheduling replacement Twitch IRC client retry', {
      reason,
      delayMs: IRC_RESTART_BASE_DELAY_MS,
    });
    replacementRetryTimer = dependencies.setTimeout((): void => {
      replacementRetryTimer = null;
      void recover(reason, true);
    }, IRC_RESTART_BASE_DELAY_MS);
  };

  const scheduleReconnectWatchdog = (reason: string): void => {
    if (stopping || reconnectWatchdog) {
      return;
    }
    recoveryStartedAt = dependencies.now();
    recoveryReason = reason;
    const episode = ++recoveryEpisode;
    reconnectWatchdog = dependencies.setTimeout((): void => {
      reconnectWatchdog = null;

      if (!isReady() && episode === recoveryEpisode) {
        recoveryPromise = null;
        void replaceClient(`Twitch IRC recovery deadline exceeded: ${reason}`);
      }
    }, IRC_RECONNECT_WATCHDOG_MS);
  };

  const getIrcPassword = async (): Promise<string> => {
    const credential = await tokenService.ensureFreshCredential();
    return credential.access_token;
  };

  const attachClientListeners = (nextClient: TmiClient): void => {
    nextClient.on(
      'message',
      async (event: MessageEvent): Promise<void> => {
        const incomingMessage = toIncomingIrcMessage(event);
        lastInboundAt = dependencies.now();

        messageLogger.info('Incoming chat message received', {
          direction: 'incoming',
          channel: incomingMessage.channel,
          messageId: event.message.id,
          author: event.user.login,
          text: event.message.text,
          generation: nextClient.connectionStatus.generation,
          delivery: 'received',
        });

        if (incomingMessage.self) {
          return;
        }

        const messageId = event.message.id;

        if (messageId) {
          if (seenIncomingMessageIds.has(messageId)) {
            return;
          }

          seenIncomingMessageIds.add(messageId);
        }

        try {
          await incomingQueue.add('incoming-message', incomingMessage);
          messageLogger.info('Incoming chat message queued', {
            direction: 'incoming',
            channel: incomingMessage.channel,
            messageId: event.message.id,
            author: event.user.login,
            generation: nextClient.connectionStatus.generation,
            delivery: 'queued',
          });
        } catch (error) {
          messageLogger.error('Incoming chat message queue failed', {
            direction: 'incoming',
            channel: incomingMessage.channel,
            messageId: event.message.id,
            author: event.user.login,
            generation: nextClient.connectionStatus.generation,
            delivery: 'queue_failed',
            error: getErrorMessage(error),
          });
          logger.error('Failed to enqueue incoming IRC message', {
            message: getErrorMessage(error),
          });
        }
      },
    );

    nextClient.on('connect', (): void => {
      if (client !== nextClient || stopping) {
        return;
      }

      connectionLogger.info('Twitch IRC connected');
    });

    nextClient.on('stateChange', ({ current, generation }: {
      current: TmiClient['state'];
      generation: number;
    }): void => {
      if (client !== nextClient || stopping) return;
      activeGeneration = generation;
      setConnectionState(toChatterConnectionState(current, joinedExpectedChannel));
    });

    nextClient.on('join', ({ channel }: { channel: Channel }): void => {
      if (client !== nextClient || stopping) {
        return;
      }

      connectionLogger.info('Twitch IRC joined channel', channel.toString());
      if (channel.login !== expectedChannelLogin) {
        return;
      }

      joinedExpectedChannel = true;
      activeGeneration = nextClient.connectionStatus.generation;
      setConnectionState('ready');
      recoveryStartedAt = null;
      recoveryReason = null;
      recoveryEpisode++;
      clearReconnectWatchdog();
      clearRestartTimer();
      scheduleSender();
    });

    nextClient.on('part', ({ channel }: { channel: Channel }): void => {
      if (client !== nextClient || stopping) {
        return;
      }

      connectionLogger.warn('Twitch IRC left channel', { channel: channel.toString() });
      if (channel.login !== expectedChannelLogin) {
        return;
      }

      joinedExpectedChannel = false;
      setConnectionState('joining');
      scheduleReconnectWatchdog(`parted ${channel.toString()}`);
    });

    nextClient.on('close', ({
      reason, code, wasCloseCalled, wasClean, generation, lastInboundAt: transportLastInboundAt,
    }: {
      reason: string;
      code: number;
      wasCloseCalled: boolean;
      wasClean?: boolean;
      generation: number;
      lastInboundAt?: number;
    }): void => {
      if (client !== nextClient || stopping) {
        return;
      }

      joinedExpectedChannel = false;
      setConnectionState('disconnected');
      connectionLogger.warn('Twitch IRC disconnected', {
        reason, code, wasCloseCalled, wasClean, generation, transportLastInboundAt,
      });
      scheduleReconnectWatchdog(reason || `socket closed with code ${code}`);
      if (!wasCloseCalled) void recover(reason || `socket closed with code ${code}`);
    });

    nextClient.on('reconnecting', ({ attempts, waitTime, reason, generation, scheduledAt }: {
      attempts: number;
      waitTime: number;
      reason: string;
      generation: number;
      scheduledAt: number;
    }): void => {
      if (client !== nextClient || stopping) {
        return;
      }

      joinedExpectedChannel = false;
      setConnectionState('recovering');
      connectionLogger.warn('Twitch IRC reconnecting', {
        attempts, waitTime, reason, generation, scheduledAt,
      });
      scheduleReconnectWatchdog(reason);
      void recover(reason);
    });

    nextClient.on('socketError', (event: Event): void => {
      if (client === nextClient && !stopping) {
        connectionLogger.error('Twitch IRC socket error', {
          ...getSocketErrorMetadata(event),
          generation: nextClient.connectionStatus.generation,
          state: nextClient.connectionStatus.state,
        });
      }
    });

    nextClient.on('error', (error: Error): void => {
      if (client === nextClient && !stopping) {
        logger.error('Twitch IRC client error', {
          name: error.name,
          message: getErrorMessage(error),
          generation: nextClient.connectionStatus.generation,
          state: nextClient.connectionStatus.state,
        });
        if (error instanceof AuthenticationError || connectionState !== 'ready') {
          void recover(
            getErrorMessage(error),
            error instanceof AuthenticationError && !(error as AuthenticationError).transient,
          );
        }
      }
    });

    nextClient.on('pong', (): void => {
      if (client === nextClient && !stopping) {
        lastPongAt = dependencies.now();
        if (connectionState === 'degraded' && joinedExpectedChannel) {
          consecutiveAcknowledgementFailures = 0;
          setConnectionState('ready');
        }
        connectionLogger.info('Twitch IRC pong', {
          latencyMs: nextClient.keepalive.latencyMs,
          generation: nextClient.connectionStatus.generation,
          lastInboundAt: nextClient.connectionStatus.lastInboundAt,
          consecutiveAcknowledgementFailures,
        });
      }
    });
  };

  const createClient = (): Client => {
    const nextClient = dependencies.createClient({
      token: getIrcPassword,
      channels,
    });

    attachClientListeners(nextClient);

    return nextClient;
  };

  async function replaceClient(reason: string): Promise<void> {
    if (stopping) {
      return;
    }

    clearReconnectWatchdog();
    joinedExpectedChannel = false;
    setConnectionState('recovering');
    connectionLogger.warn('Restarting Twitch IRC client', { reason });

    const previousClient = client;
    client = null;

    if (previousClient) {
      disconnectClient(previousClient);
    }

    const nextClient = createClient();
    client = nextClient;

    try {
      nextClient.connect();
      await nextClient.waitUntilReady();
    } catch (error) {
      if (client === nextClient) {
        client = null;
      }

      logger.error('Twitch IRC client restart failed', {
        message: getErrorMessage(error),
      });
      scheduleRestart(getErrorMessage(error));
    }
  }

  function recover(reason: string, replaceImmediately = false): Promise<void> {
    if (stopping) return Promise.resolve();
    if (recoveryPromise) return recoveryPromise;
    setConnectionState('recovering');
    const recoveringClient = client;
    recoveryPromise = (async (): Promise<void> => {
      try {
        if (!recoveringClient || replaceImmediately) {
          await replaceClient(reason);
          return;
        }
        await recoveringClient.reconnect(reason);
        await recoveringClient.waitUntilReady();
        if (client === recoveringClient && !stopping) {
          if (!joinedExpectedChannel) {
            throw new Error('Transport became ready without joining the expected channel');
          }
          activeGeneration = recoveringClient.connectionStatus.generation;
          setConnectionState('ready');
        }
      } catch (error) {
        if (!stopping) await replaceClient(getErrorMessage(error));
      }
    })().finally((): void => {
      recoveryPromise = null;
    });
    return recoveryPromise;
  }

  return {
    async start(): Promise<void> {
      const credential = await tokenService.ensureFreshCredential();

      if (!credential) {
        logger.error('Twitch credential is missing; chatter will run in receive-only mode');
        return;
      }

      client = createClient();
      client.connect();

      if (!isReady()) {
        scheduleReconnectWatchdog('initial connect did not join configured channel');
      }

      startEventLoopDriftMonitor();
      scheduleSender();
    },
    async stop(): Promise<void> {
      if (stopping) {
        return;
      }

      stopping = true;
      clearReconnectWatchdog();
      clearRestartTimer();
      if (senderTimer) {
        dependencies.clearTimeout(senderTimer);
        senderTimer = null;
      }
      if (eventLoopDriftTimer) {
        dependencies.clearInterval(eventLoopDriftTimer);
        eventLoopDriftTimer = null;
      }
      unsubscribeScheduler();
      setConnectionState('stopping');

      const connectedClient = client;
      client = null;

      try {
        if (connectedClient) {
          connectedClient.close();
        }
      } finally {
        await incomingQueue.close();
      }
    },
  };
}
