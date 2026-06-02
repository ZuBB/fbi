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
    const warnings = [...job.data.event.serviceFields.parseWarnings];
    let normalizedMessageType = rawMessageType;

    if (!rawMessageType) {
      normalizedMessageType = BotsMessageType.MISSING_TYPE;
      warnings.push('missing-message-type');
    } else if (!KNOWN_MESSAGE_TYPES.has(rawMessageType)) {
      normalizedMessageType = BotsMessageType.UNKNOWN_TYPE;
      warnings.push('unknown-message-type');
    }

    const event: MessageEventEnvelope = {
      ...job.data.event,
      transformedEvent: {
        ...job.data.event.transformedEvent,
        messageType: normalizedMessageType,
      },
      serviceFields: {
        ...job.data.event.serviceFields,
        parseWarnings: warnings,
        processedAt: new Date().toISOString(),
        worker: WORKER_NAME,
      },
    };

    const condition0 = author === HOMKAS_FISHING_BOT_AUTHOR;
    const condition1 = normalizedMessageType === BotsMessageType.MISSING_TYPE;
    const condition2 = normalizedMessageType === BotsMessageType.UNKNOWN_TYPE;

    if (condition0 && (condition1 || condition2)) {
      await writeUnknownTypeLog(event);
    }

    await persistMessageQueue.add('persist-message', { event });
  };
}
