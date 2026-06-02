import type { Queue } from 'bullmq';

import { createLogger } from '../../../shared/logging/logger.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type {
  MessageEventEnvelope,
  MessageJobData,
} from '../../../shared/protocol/chat.js';
import { writeWorkerLog } from '../utils/write-worker-log.js';
import { HOMKAS_FISHING_BOT_AUTHOR } from '../../../shared/config/chat.js';

type Logger = ReturnType<typeof createLogger>;

type CreateValidateMessageTypeWorkerHandlerOptions = {
  logger: Logger;
  persistMessageQueue: Queue<MessageJobData, unknown, string>;
};

const WORKER_NAME = 'message-type';
const KNOWN_MESSAGE_TYPES = new Set<string>(Object.values(BotsMessageType));

const writeUnknownTypeLog = async (event: MessageEventEnvelope) => {
  await writeWorkerLog(WORKER_NAME, event);
};

export function createValidateMessageTypeWorkerHandler({
  logger,
  persistMessageQueue,
}: CreateValidateMessageTypeWorkerHandlerOptions) {
  return async (job: { data: MessageJobData }) => {
    const rawMessageType = job.data.event.transformedEvent.messageType;
    const author = job.data.event.originalEvent.author;

    const event: MessageEventEnvelope = {
      ...job.data.event,
      transformedEvent: { ...job.data.event.transformedEvent },
      serviceFields: {
        ...job.data.event.serviceFields,
        processedAt: new Date().toISOString(),
        worker: WORKER_NAME,
      },
    };

    const missingMessageType = !rawMessageType;
    const unknownMessageType =
      !!rawMessageType && !KNOWN_MESSAGE_TYPES.has(rawMessageType);

    if (author === HOMKAS_FISHING_BOT_AUTHOR && (missingMessageType || unknownMessageType)) {
      await writeUnknownTypeLog(event);
    }

    await persistMessageQueue.add('persist-message', { event });
  };
}
