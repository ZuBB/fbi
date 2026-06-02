import { createLogger } from '../../../shared/logging/logger.js';
import type { MessageJobData } from '../../../shared/protocol/chat.js';
import { ChatRepository } from '../../../shared/chat/chat-repository.js';

type Logger = ReturnType<typeof createLogger>;

type CreatePersistMessageWorkerHandlerOptions = {
  chatRepository: ChatRepository;
  logger: Logger;
  onPersisted?: () => void;
};

const WORKER_NAME = 'persist';

export function createPersistMessageWorkerHandler({
  chatRepository,
  logger,
  onPersisted,
}: CreatePersistMessageWorkerHandlerOptions) {
  return async (job: { data: MessageJobData }) => {
    const event = {
      ...job.data.event,
      serviceFields: {
        ...job.data.event.serviceFields,
        worker: WORKER_NAME,
      },
    };

    await chatRepository.insertChatMessage({
      message_id: event.messageId,
      occured_at: event.originalEvent.occuredAt,
      message_type: event.transformedEvent.messageType ?? null,
      author: event.originalEvent.author,
      addressee: event.originalEvent.addressee,
      message: event.originalEvent.message,
    });
    onPersisted?.();

    logger.info('Persisted chat message', {
      worker: WORKER_NAME,
      messageId: event.messageId,
      occuredAt: event.originalEvent.occuredAt,
    });
  };
}
