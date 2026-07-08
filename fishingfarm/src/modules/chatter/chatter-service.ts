import tmi, { type ChatUserstate } from 'tmi.js';

import {
  createChatterIncomingQueue,
  createChatterOutgoingQueue,
  createChatterOutgoingWorker,
} from '../../infra/queue/chat-queues.js';
import { AuthCredentialsRepository, OutgoingMessagesRepository } from '../../infra/db/index.js';
import {
  BoundedIdSet,
  runtimeConfig,
  type LoggerInstance,
  type ServiceDependencies,
} from '../../shared/index.js';
import { TwitchTokenService } from '../token-manager/twitch-token-service.js';
import { OutgoingMessageRateLimiter } from './outgoing-message-rate-limiter.js';

const INCOMING_MESSAGE_DEDUPE_LIMIT = 2000;
const OUTGOING_MESSAGE_MIN_INTERVAL_MS = 2000;
const IRC_RECONNECT_WATCHDOG_MS = 60_000;
const IRC_RESTART_BASE_DELAY_MS = 1_000;
const IRC_RESTART_MAX_DELAY_MS = 30_000;

const username = runtimeConfig.chatter.senderUsername;
const channels = [runtimeConfig.chatter.channelUsername];
const connection = { reconnect: true, secure: true };

type TmiClient = InstanceType<typeof tmi.Client>;
type TmiClientWithMaxReconnect = TmiClient & {
  on(event: 'maxreconnect', listener: () => void): TmiClient;
};
type OutgoingMessageClient = Pick<TmiClient, 'say'>;
type OutgoingMessageProcessorOptions = {
  client: OutgoingMessageClient | null;
  ircConnected: boolean;
  isTransientIrcSendError: (error: unknown) => boolean;
  logger: LoggerInstance;
  outgoingMessagesRepository: OutgoingMessagesRepository;
  outgoingMessageRateLimiter: Pick<OutgoingMessageRateLimiter, 'waitForTurn'>;
};

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const getId = (tags: ChatUserstate): string | null => {
  const value = tags.id;

  return typeof value === 'string' && value.trim() ? value : null;
};

const removeClientListeners = (client: TmiClient) => {
  const removableClient = client as {
    removeAllListeners?: (eventName?: string) => void;
  };

  removableClient.removeAllListeners?.();
};

export const processOutgoingMessage = async (
  outgoingMessageId: number,
  {
    client,
    ircConnected,
    isTransientIrcSendError,
    logger,
    outgoingMessagesRepository,
    outgoingMessageRateLimiter,
  }: OutgoingMessageProcessorOptions,
) => {
  const row = await outgoingMessagesRepository.findOutgoingMessageById(outgoingMessageId);

  if (!row) {
    logger.warn('Outgoing message was not found', { outgoingMessageId });
    return;
  }

  if (row.status === 'sent' || row.status === 'skipped') {
    return;
  }

  if (row.skip_command_sending === 1) {
    await outgoingMessagesRepository.markSkipped(row.id);
    logger.info('Skipped outgoing command send', {
      outgoingMessageId: row.id,
      channel: row.channel,
      message: row.message,
    });
    return;
  }

  if (!client || !ircConnected) {
    throw new Error('Twitch IRC client is not connected');
  }

  try {
    await outgoingMessageRateLimiter.waitForTurn();
    await outgoingMessagesRepository.markSending(row.id);
    await client.say(row.channel, row.message);
    await outgoingMessagesRepository.markSent(row.id);
  } catch (error) {
    if (!isTransientIrcSendError(error)) {
      await outgoingMessagesRepository.markFailed(row.id, getErrorMessage(error));
    }

    throw error;
  }
};

export function createChatterService({ db, logger }: ServiceDependencies) {
  const incomingQueue = createChatterIncomingQueue();
  const outgoingQueue = createChatterOutgoingQueue();
  const outgoingMessagesRepository = new OutgoingMessagesRepository(db);
  const repository = new AuthCredentialsRepository(db);
  const tokenService = new TwitchTokenService({ repository, logger });
  const outgoingMessageRateLimiter = new OutgoingMessageRateLimiter(
    OUTGOING_MESSAGE_MIN_INTERVAL_MS,
  );

  let client: TmiClient | null = null;
  let outgoingWorker: ReturnType<typeof createChatterOutgoingWorker> | null = null;
  let ircConnected = false;
  let stopping = false;
  let reconnectWatchdog: ReturnType<typeof setTimeout> | null = null;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  let restartDelayMs = IRC_RESTART_BASE_DELAY_MS;
  const seenIncomingMessageIds = new BoundedIdSet(INCOMING_MESSAGE_DEDUPE_LIMIT);

  const clearReconnectWatchdog = () => {
    if (reconnectWatchdog) {
      clearTimeout(reconnectWatchdog);
      reconnectWatchdog = null;
    }
  };

  const clearRestartTimer = () => {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  };

  const enqueuePendingOutgoingMessages = async () => {
    const rows = [
      ...(await outgoingMessagesRepository.findMessagesByStatus('pending')),
      ...(await outgoingMessagesRepository.findMessagesByStatus('sending')),
    ];

    for (const row of rows) {
      await outgoingQueue.add(
        'send-outgoing-message',
        { outgoingMessageId: row.id },
        { jobId: `outgoing-${row.id}` },
      );
    }

    if (rows.length > 0) {
      logger.info('Requeued pending outgoing messages', { count: rows.length });
    }
  };

  const scheduleRestart = (reason: string) => {
    if (stopping || restartTimer) {
      return;
    }

    const delayMs = restartDelayMs;
    restartDelayMs = Math.min(
      Math.round(restartDelayMs * 1.5),
      IRC_RESTART_MAX_DELAY_MS,
    );

    logger.warn('Scheduling Twitch IRC client restart', { reason, delayMs });
    restartTimer = setTimeout(() => {
      restartTimer = null;
      void restartClient(reason);
    }, delayMs);
  };

  const scheduleReconnectWatchdog = (reason: string) => {
    if (stopping) {
      return;
    }

    clearReconnectWatchdog();
    reconnectWatchdog = setTimeout(() => {
      reconnectWatchdog = null;

      if (!ircConnected) {
        void restartClient(`Twitch IRC reconnect stalled: ${reason}`);
      }
    }, IRC_RECONNECT_WATCHDOG_MS);
  };

  const isTransientIrcSendError = (error: unknown) => {
    return !ircConnected || getErrorMessage(error) === 'Not connected to server.';
  };

  const handleOutgoingJob: Parameters<typeof createChatterOutgoingWorker>[0] = async (job) => {
    await processOutgoingMessage(job.data.outgoingMessageId, {
      client,
      ircConnected,
      isTransientIrcSendError,
      logger,
      outgoingMessagesRepository,
      outgoingMessageRateLimiter,
    });
  };

  const getIrcPassword = async () => {
    const credential = await tokenService.ensureFreshCredential();
    return `oauth:${credential.access_token}`;
  };

  const attachClientListeners = (nextClient: TmiClient) => {
    nextClient.on(
      'message',
      async (channel: string, tags: ChatUserstate, message: string, self: boolean) => {
        if (self) {
          return;
        }

        const messageId = getId(tags);

        if (messageId) {
          if (seenIncomingMessageIds.has(messageId)) {
            return;
          }

          seenIncomingMessageIds.add(messageId);
        }

        const event = { channel, tags, message, self };

        try {
          await incomingQueue.add('incoming-message', event);
        } catch (error) {
          logger.error('Failed to enqueue incoming IRC message', {
            message: getErrorMessage(error),
          });
        }
      },
    );

    nextClient.on('connected', (address: string, port: number) => {
      if (client !== nextClient || stopping) {
        return;
      }

      ircConnected = true;
      restartDelayMs = IRC_RESTART_BASE_DELAY_MS;
      clearReconnectWatchdog();
      clearRestartTimer();

      void enqueuePendingOutgoingMessages().catch((error) => {
        logger.error('Failed to requeue outgoing messages after IRC reconnect', {
          message: getErrorMessage(error),
        });
      });
    });

    nextClient.on('disconnected', (reason: string) => {
      if (client !== nextClient || stopping) {
        return;
      }

      ircConnected = false;
      logger.warn('Twitch IRC disconnected', { reason });
      scheduleReconnectWatchdog(reason);
    });

    nextClient.on('reconnect', () => {
      if (client !== nextClient || stopping) {
        return;
      }

      ircConnected = false;
      logger.warn('Twitch IRC reconnecting');
      scheduleReconnectWatchdog('reconnect event');
    });

    (nextClient as TmiClientWithMaxReconnect).on('maxreconnect', () => {
      if (client !== nextClient || stopping) {
        return;
      }

      ircConnected = false;
      scheduleRestart('maximum Twitch IRC reconnect attempts reached');
    });
  };

  const createClient = () => {
    const identity = { username, password: getIrcPassword };
    const nextClient = new tmi.Client({
      connection,
      identity,
      channels,
      logger: {
        info(message: string) {
          logger.info(`Twitch IRC: ${message}`);
        },
        warn(message: string) {
          logger.warn(`Twitch IRC: ${message}`);
        },
        error(message: string) {
          logger.error(`Twitch IRC: ${message}`);
        },
      },
    });

    attachClientListeners(nextClient);

    return nextClient;
  };

  async function disconnectClient(disconnectedClient: TmiClient) {
    removeClientListeners(disconnectedClient);

    try {
      await disconnectedClient.disconnect();
    } catch (error) {
      logger.warn('Twitch IRC client disconnect failed during restart', {
        message: getErrorMessage(error),
      });
    }
  }

  async function restartClient(reason: string) {
    if (stopping) {
      return;
    }

    clearReconnectWatchdog();
    ircConnected = false;
    logger.warn('Restarting Twitch IRC client', { reason });

    const previousClient = client;
    client = null;

    if (previousClient) {
      await disconnectClient(previousClient);
    }

    const nextClient = createClient();
    client = nextClient;

    try {
      await nextClient.connect();
    } catch (error) {
      if (client === nextClient) {
        removeClientListeners(nextClient);
        client = null;
      }

      logger.error('Twitch IRC client restart failed', {
        message: getErrorMessage(error),
      });
      scheduleRestart(getErrorMessage(error));
    }
  }

  return {
    async start() {
      const credential = await tokenService.ensureFreshCredential();

      if (!credential) {
        logger.error('Twitch credential is missing; chatter will run in receive-only mode');
        return;
      }

      client = createClient();
      await client.connect();

      if (!ircConnected) {
        scheduleReconnectWatchdog('initial connect completed without connected event');
      }

      outgoingWorker = createChatterOutgoingWorker(handleOutgoingJob);
      await enqueuePendingOutgoingMessages();
    },
    async stop() {
      if (stopping) {
        return;
      }

      stopping = true;
      clearReconnectWatchdog();
      clearRestartTimer();
      ircConnected = false;

      const connectedClient = client;
      client = null;

      try {
        if (connectedClient) {
          removeClientListeners(connectedClient);
          await connectedClient.disconnect();
        }
      } finally {
        if (outgoingWorker) {
          await outgoingWorker.close();
          outgoingWorker = null;
        }

        await incomingQueue.close();
        await outgoingQueue.close();
      }
    },
  };
}
