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
const MESSAGE_TYPE_MAPPER = {
  '🏪': BotsMessageType.MARKET_GOODS_AVAILABILITY,
  '🌍': BotsMessageType.WEEKLY_QUEST_INFO,
};

const decipherBotsMessageType = ({
  message,
  originalMessageType,
}: {
  message: string;
  originalMessageType: string | null;
}): BotsMessageType | string | undefined => {
  const messageTypeMarker = originalMessageType?.trim() || message[0];
  const messageType =
    MESSAGE_TYPE_MAPPER[messageTypeMarker as keyof typeof MESSAGE_TYPE_MAPPER];

  return messageType || originalMessageType || undefined;
};

export function createDecipherMessageTypeWorkerHandler({
  logger,
  validateAddresseeQueue,
}: CreateDecipherMessageTypeWorkerHandlerOptions) {
  return async (job: { data: ChatDecipherMessageTypeJobData }) => {
    const { originalEvent } = job.data.event;
    const transformedEvent = { ...job.data.event.transformedEvent };

    if (originalEvent.author === HOMKAS_FISHING_BOT_AUTHOR) {
      const messageType = decipherBotsMessageType({
        message: originalEvent.message,
        originalMessageType: originalEvent.messageType,
      });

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
