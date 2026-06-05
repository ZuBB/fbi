import type { Queue } from 'bullmq';

import { HOMKAS_FISHING_BOT_AUTHOR } from '../../../shared/config/chat.js';
import { createLogger } from '../../../shared/logging/logger.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type {
  MessageEventEnvelope,
  MessageJobData,
} from '../../../shared/protocol/chat.js';
import { writeWorkerLog } from '../utils/write-worker-log.js';

type Logger = ReturnType<typeof createLogger>;

type CreateValidateMessageAddresseeWorkerHandlerOptions = {
  logger: Logger;
  validateMessageTypeQueue: Queue<MessageJobData, unknown, string>;
};

const WORKER_NAME = 'addressee';
const MESSAGE_TYPES_WITH_OPTIONAL_ADDRESSEE = new Set<BotsMessageType>([
  BotsMessageType.GOODS_AVAILABILITY,
  BotsMessageType.WEEKLY_QUEST_INFO,
  BotsMessageType.WEATHER,
  BotsMessageType.PROBABLE_FISH_DURING_NIGHT,
  BotsMessageType.PROBABLE_FISH_DURING_DAY,
  BotsMessageType.DAILY_QUEST_OPTIONS,
  BotsMessageType.TWO_DAY_EVENT,
  BotsMessageType.TOP_FUR_EARNERS,
]);

const writeSuspiciousLog = async (event: MessageEventEnvelope) => {
  await writeWorkerLog(WORKER_NAME, event);
};

export function createValidateMessageAddresseeWorkerHandler({
  logger,
  validateMessageTypeQueue,
}: CreateValidateMessageAddresseeWorkerHandlerOptions) {
  return async (job: { data: MessageJobData }) => {
    const addressee = job.data.event.originalEvent.addressee?.trim();
    const messageType = job.data.event.transformedEvent.messageType as BotsMessageType;
    const author = job.data.event.originalEvent.author;

    const isAuthorBot = author === HOMKAS_FISHING_BOT_AUTHOR;
    const addresseeRequired = !MESSAGE_TYPES_WITH_OPTIONAL_ADDRESSEE.has(messageType);

    const event: MessageEventEnvelope = {
      ...job.data.event,
      transformedEvent: { ...job.data.event.transformedEvent },
      serviceFields: {
        ...job.data.event.serviceFields,
        processedAt: new Date().toISOString(),
        worker: WORKER_NAME,
      },
    };

    if (isAuthorBot && addresseeRequired && !addressee) {
      await writeSuspiciousLog(event);
    }

    await validateMessageTypeQueue.add('validate-message-type', { event });
  };
}
