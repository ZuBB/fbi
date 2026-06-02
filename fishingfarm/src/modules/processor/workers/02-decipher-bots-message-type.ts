import type { Queue } from 'bullmq';

import { HOMKAS_FISHING_BOT_AUTHOR } from '../../../shared/config/chat.js';
import { createLogger } from '../../../shared/logging/logger.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type {
  ChatDecipherMessageTypeJobData,
  ChatEventEnvelope,
  ChatValidateAddresseeJobData,
} from '../../../shared/protocol/chat.js';

type Logger = ReturnType<typeof createLogger>;

type CreateDecipherMessageTypeWorkerHandlerOptions = {
  logger: Logger;
  validateAddresseeQueue: Queue<ChatValidateAddresseeJobData, unknown, string>;
};

const WORKER_NAME = 'message-type';
const MARKET_MESSAGE_PREFIX = '🏪';

const decipherBotsMessageType = (message: string): BotsMessageType | undefined => {
  if (message.startsWith(MARKET_MESSAGE_PREFIX)) {
    return BotsMessageType.MARKET;
  }

  return undefined;
};

export function createDecipherMessageTypeWorkerHandler({
  logger,
  validateAddresseeQueue,
}: CreateDecipherMessageTypeWorkerHandlerOptions) {
  return async (job: { data: ChatDecipherMessageTypeJobData }) => {
    const { originalEvent } = job.data.event;
    const transformedEvent = { ...job.data.event.transformedEvent };

    if (originalEvent.author === HOMKAS_FISHING_BOT_AUTHOR) {
      const messageType = decipherBotsMessageType(originalEvent.message);

      if (messageType) {
        transformedEvent.messageType = messageType;
      }
    }

    const event: ChatEventEnvelope = {
      ...job.data.event,
      transformedEvent,
      serviceFields: {
        ...job.data.event.serviceFields,
        processedAt: new Date().toISOString(),
        worker: WORKER_NAME,
      },
    };

    await validateAddresseeQueue.add('validate-message-addressee', { event });
  };
}
