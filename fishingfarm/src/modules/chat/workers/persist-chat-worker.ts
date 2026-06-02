import { createLogger } from '../../../shared/logging/logger.js';
import type { ChatPersistedJobData } from '../../../shared/protocol/chat.js';
import { ChatRepository } from '../chat-repository.js';

type Logger = ReturnType<typeof createLogger>;

type CreatePersistChatWorkerHandlerOptions = {
  chatRepository: ChatRepository;
  logger: Logger;
};

export function createPersistChatWorkerHandler({
  chatRepository,
  logger,
}: CreatePersistChatWorkerHandlerOptions) {
  return async (job: { data: ChatPersistedJobData }) => {
    await chatRepository.insertChatMessage({
      message_id: job.data.event.messageId,
      author: job.data.event.originalEvent.author,
      message: job.data.event.originalEvent.message,
      addressee: job.data.event.originalEvent.addressee,
      message_type: job.data.event.originalEvent.messageType,
      node_html: job.data.event.originalEvent.nodeHTML,
      occured_at: job.data.event.originalEvent.occuredAt,
      inserted_at: job.data.event.serviceFields.receivedAt,
    });

    logger.info('Persisted chat message', {
      messageId: job.data.event.messageId,
      occuredAt: job.data.event.originalEvent.occuredAt,
    });
  };
}
