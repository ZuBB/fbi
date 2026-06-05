import type { Queue } from 'bullmq';

import { HOMKAS_FISHING_BOT_AUTHOR } from '../../../shared/config/chat.js';
import { createLogger } from '../../../shared/logging/logger.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import { MESSAGE_TYPE_DETECTORS } from './02-message-type-detectors/index.js';
import type {
  MessageEventEnvelope,
  MessageJobData,
} from '../../../shared/protocol/chat.js';

type Logger = ReturnType<typeof createLogger>;

type CreateDetectBotMessageTypeWorkerHandlerOptions = {
  logger: Logger;
  validateAddresseeQueue: Queue<MessageJobData, unknown, string>;
};

const WORKER_NAME = 'message-type';
const detectBotMessageType = (
  message: string,
  originalMessageType: string | null,
): BotsMessageType => {
  for (const detector of MESSAGE_TYPE_DETECTORS) {
    const { check, type } = detector;
    const result = check(message, originalMessageType);

    if (!result) continue;

    return typeof type === 'string' ? type : type(message, originalMessageType);
  }

  return BotsMessageType.MISSING_TYPE;
};

export function createDetectBotMessageTypeWorkerHandler({
  logger,
  validateAddresseeQueue,
}: CreateDetectBotMessageTypeWorkerHandlerOptions) {
  return async (job: { data: MessageJobData }) => {
    const { originalEvent } = job.data.event;
    const transformedEvent = { ...job.data.event.transformedEvent };

    if (originalEvent.author === HOMKAS_FISHING_BOT_AUTHOR) {
      const { message, messageType, messageTypeFallback } = originalEvent;
      const compositeMessageType = messageType || messageTypeFallback;
      const newMessageType = detectBotMessageType(message, compositeMessageType);

      if (newMessageType) {
        transformedEvent.messageType = newMessageType;
      }
    }

    const event: MessageEventEnvelope = {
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
