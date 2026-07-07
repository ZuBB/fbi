import tmi, { type ChatUserstate } from 'tmi.js';

import {
  createChatterIncomingQueue,
  createChatterOutgoingQueue,
  createChatterOutgoingWorker,
} from '../../infra/queue/chat-queues.js';
import { AuthCredentialsRepository, OutgoingMessagesRepository } from '../../infra/db/index.js';
import { BoundedIdSet, runtimeConfig } from '../../shared/index.js';
import type { ServiceDependencies } from '../../shared/index.js';
import { TwitchTokenService } from '../token-manager/twitch-token-service.js';
import { OutgoingMessageRateLimiter } from './outgoing-message-rate-limiter.js';

const INCOMING_MESSAGE_DEDUPE_LIMIT = 2000;
const OUTGOING_MESSAGE_MIN_INTERVAL_MS = 2000;

const username = runtimeConfig.chatter.senderUsername;
const channels = [runtimeConfig.chatter.channelUsername];
const connection = { reconnect: true, secure: true };

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const getId = (tags: ChatUserstate): string | null => {
  const value = tags.id;

  return typeof value === 'string' && value.trim() ? value : null;
};

const removeClientListeners = (client: InstanceType<typeof tmi.Client>) => {
  const removableClient = client as {
    removeAllListeners?: (eventName?: string) => void;
  };

  removableClient.removeAllListeners?.('message');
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

  let client: InstanceType<typeof tmi.Client> | null = null;
  let outgoingWorker: ReturnType<typeof createChatterOutgoingWorker> | null = null;
  let stopping = false;
  const seenIncomingMessageIds = new BoundedIdSet(INCOMING_MESSAGE_DEDUPE_LIMIT);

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

  const handleOutgoingJob: Parameters<typeof createChatterOutgoingWorker>[0] = async (job) => {
    if (!client) {
      throw new Error('Twitch IRC client is not connected');
    }

    const row = await outgoingMessagesRepository.findOutgoingMessageById(
      job.data.outgoingMessageId,
    );

    if (!row) {
      logger.warn('Outgoing message was not found', {
        outgoingMessageId: job.data.outgoingMessageId,
      });
      return;
    }

    if (row.status === 'sent') {
      return;
    }

    try {
      await outgoingMessageRateLimiter.waitForTurn();
      await outgoingMessagesRepository.markSending(row.id);
      await client.say(row.channel, row.message);
      await outgoingMessagesRepository.markSent(row.id);
    } catch (error) {
      await outgoingMessagesRepository.markFailed(row.id, getErrorMessage(error));
      throw error;
    }
  };

  const getIrcPassword = async () => {
    const credential = await tokenService.ensureFreshCredential();
    return `oauth:${credential.access_token}`;
  };

  return {
    async start() {
      const credential = await tokenService.ensureFreshCredential();

      if (!credential) {
        logger.error('Twitch credential is missing; chatter will run in receive-only mode');
        return;
      }

      const identity = { username, password: getIrcPassword };
      client = new tmi.Client({ connection, identity, channels });

      client.on('message', async (channel: string, tags: ChatUserstate, message: string, self: boolean) => {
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

        const event  = { channel, tags, message, self };
        await incomingQueue.add('incoming-message', event);
      });

      await client.connect();

      outgoingWorker = createChatterOutgoingWorker(handleOutgoingJob);
      await enqueuePendingOutgoingMessages();

      logger.info('connected to Twitch IRC');
    },
    async stop() {
      if (stopping) {
        return;
      }

      stopping = true;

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
