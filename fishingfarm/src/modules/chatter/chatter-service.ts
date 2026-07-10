import tmi, { type ChatUserstate } from 'tmi.js';

import {
  createChatterIncomingQueue,
} from '../../infra/queue/chat-queues.js';
import { AuthCredentialsRepository } from '../../infra/db/index.js';
import {
  BoundedIdSet,
  runtimeConfig,
  type LoggerInstance,
  type ServiceDependencies,
} from '../../shared/index.js';
import { TwitchTokenService } from '../token-manager/twitch-token-service.js';
import type { MessageScheduler } from '../scheduler/index.js';

const INCOMING_MESSAGE_DEDUPE_LIMIT = 2000;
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

export function createChatterService({
  db,
  logger,
  scheduler,
}: ServiceDependencies & { scheduler: MessageScheduler }) {
  const incomingQueue = createChatterIncomingQueue();
  const repository = new AuthCredentialsRepository(db);
  const tokenService = new TwitchTokenService({ repository, logger });
  let client: TmiClient | null = null;
  let ircConnected = false;
  let stopping = false;
  let reconnectWatchdog: ReturnType<typeof setTimeout> | null = null;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  let senderTimer: ReturnType<typeof setTimeout> | null = null;
  let senderRunning = false;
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

  const scheduleSender = (delayMs = 0) => {
    if (stopping) return;
    if (senderTimer) clearTimeout(senderTimer);
    senderTimer = setTimeout(() => {
      senderTimer = null;
      void runSender();
    }, Math.max(0, delayMs));
  };

  const runSender = async () => {
    if (stopping || senderRunning) return;
    if (!client || !ircConnected) {
      scheduleSender(250);
      return;
    }
    const waitMs = scheduler.millisecondsUntilNextAttempt();
    if (waitMs > 0) {
      scheduleSender(waitMs);
      return;
    }
    senderRunning = true;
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
        if (!message.skipCommandSending) {
          await client.say(message.channel, message.message);
        }
        scheduler.markSent(message);
      } catch (error) {
        scheduler.markFailed(message, getErrorMessage(error));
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

  const unsubscribeScheduler = scheduler.onChange(() => scheduleSender());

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

      scheduleSender();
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

      scheduleSender();
    },
    async stop() {
      if (stopping) {
        return;
      }

      stopping = true;
      clearReconnectWatchdog();
      clearRestartTimer();
      if (senderTimer) {
        clearTimeout(senderTimer);
        senderTimer = null;
      }
      unsubscribeScheduler();
      ircConnected = false;

      const connectedClient = client;
      client = null;

      try {
        if (connectedClient) {
          removeClientListeners(connectedClient);
          await connectedClient.disconnect();
        }
      } finally {
        await incomingQueue.close();
      }
    },
  };
}
