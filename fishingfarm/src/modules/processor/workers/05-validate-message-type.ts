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

const writeUnknownTypeLog = async (event: MessageEventEnvelope) => {
  await writeWorkerLog(WORKER_NAME, event);
};

export function createValidateMessageTypeWorkerHandler({
  logger,
  persistMessageQueue,
}: CreateValidateMessageTypeWorkerHandlerOptions) {
  return async (job: { data: MessageJobData }) => {
    const messageType = job.data.event.transformedEvent.messageType;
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

    const case1 = messageType === BotsMessageType.UNKNOWN_TYPE;
    const case2 = messageType === BotsMessageType.MISSING_TYPE;

    if (author === HOMKAS_FISHING_BOT_AUTHOR && (case1 || case2)) {
      await writeUnknownTypeLog(event);
    }

    await persistMessageQueue.add('persist-message', { event });
  };
}
