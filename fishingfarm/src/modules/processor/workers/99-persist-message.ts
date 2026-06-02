import { createLogger } from '../../../shared/logging/logger.js';
import type { ChatPersistedJobData } from '../../../shared/protocol/chat.js';
import { ChatRepository } from '../../../shared/chat/chat-repository.js';

type Logger = ReturnType<typeof createLogger>;

type CreatePersistMessageWorkerHandlerOptions = {
  chatRepository: ChatRepository;
  logger: Logger;
};

const WORKER_NAME = 'persist';

export function createPersistMessageWorkerHandler({
  chatRepository,
  logger,
}: CreatePersistMessageWorkerHandlerOptions) {
  return async (job: { data: ChatPersistedJobData }) => {
    const event = {
      ...job.data.event,
      serviceFields: {
        ...job.data.event.serviceFields,
        worker: WORKER_NAME,
      },
    };

    await chatRepository.insertChatMessage({
      message_id: event.messageId,
      author: event.originalEvent.author,
      message: event.originalEvent.message,
      addressee: event.originalEvent.addressee,
      message_type:
        event.transformedEvent.messageType ?? event.originalEvent.messageType,
      node_html: event.originalEvent.nodeHTML,
      occured_at: event.originalEvent.occuredAt,
      inserted_at: event.serviceFields.receivedAt,
    });

    logger.info('Persisted chat message', {
      worker: WORKER_NAME,
      messageId: event.messageId,
      occuredAt: event.originalEvent.occuredAt,
    });
  };
}
