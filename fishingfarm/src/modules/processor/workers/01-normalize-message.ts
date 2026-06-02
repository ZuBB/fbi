import type { Queue } from 'bullmq';

import { createLogger } from '../../../shared/logging/logger.js';
import type { MessageEventEnvelope, MessageJobData } from '../../../shared/protocol/chat.js';

type Logger = ReturnType<typeof createLogger>;

type CreateNormalizeMessageWorkerHandlerOptions = {
  logger: Logger;
  validateAuthorQueue: Queue<MessageJobData, unknown, string>;
};

const WORKER_NAME = 'normalize-message';
const MESSAGE_PREFIX_TO_TRIM = ', ';

export function createNormalizeMessageWorkerHandler({
  logger,
  validateAuthorQueue,
}: CreateNormalizeMessageWorkerHandlerOptions) {
  return async (job: { data: MessageJobData }) => {
    const { event: sourceEvent } = job.data;
    const { originalEvent } = sourceEvent;
    const message = originalEvent.message.startsWith(MESSAGE_PREFIX_TO_TRIM)
      ? originalEvent.message.slice(MESSAGE_PREFIX_TO_TRIM.length)
      : originalEvent.message;

    const event: MessageEventEnvelope = {
      ...sourceEvent,
      originalEvent: {
        ...originalEvent,
        message,
      },
      transformedEvent: { ...sourceEvent.transformedEvent },
      serviceFields: {
        ...sourceEvent.serviceFields,
        processedAt: new Date().toISOString(),
        worker: WORKER_NAME,
      },
    };

    await validateAuthorQueue.add('validate-message-author', { event });
  };
}
