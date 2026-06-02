import type { Queue } from 'bullmq';

import { createLogger } from '../../../shared/logging/logger.js';
import type {
  ChatEventEnvelope,
  ChatPersistedJobData,
  ChatValidateJobData,
} from '../../../shared/protocol/chat.js';

type Logger = ReturnType<typeof createLogger>;

type CreateValidateChatWorkerHandlerOptions = {
  logger: Logger;
  persistedQueue: Queue<ChatPersistedJobData, unknown, string>;
};

const getParseWarnings = (event: ChatEventEnvelope) => {
  const warnings: string[] = [];
  const { originalEvent } = event;

  if (!originalEvent.author.trim()) {
    warnings.push('missing-author');
  }

  if (!originalEvent.message.trim()) {
    warnings.push('missing-message');
  }

  if (!originalEvent.nodeHTML.trim()) {
    warnings.push('missing-node-html');
  }

  if (
    originalEvent.messageType &&
    originalEvent.messageType === originalEvent.message &&
    !originalEvent.addressee
  ) {
    warnings.push('suspicious-message-type');
  }

  return warnings;
};

export function createValidateChatWorkerHandler({
  logger,
  persistedQueue,
}: CreateValidateChatWorkerHandlerOptions) {
  return async (job: { data: ChatValidateJobData }) => {
    const warnings = getParseWarnings(job.data.event);
    const event: ChatEventEnvelope = {
      ...job.data.event,
      transformedEvent: { ...job.data.event.transformedEvent },
      serviceFields: {
        ...job.data.event.serviceFields,
        parseWarnings: warnings,
        processedAt: new Date().toISOString(),
      },
    };

    await persistedQueue.add('persist-chat-message', { event });

    logger.info('Validated chat message', {
      messageId: event.messageId,
      parseWarnings: event.serviceFields.parseWarnings,
    });
  };
}
