import type { Queue } from 'bullmq';

import { HOMKAS_FISHING_BOT_AUTHOR } from '../../../shared/config/chat.js';
import { createLogger } from '../../../shared/logging/logger.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type {
  ChatEventEnvelope,
  ChatPersistedJobData,
  ChatValidateAddresseeJobData,
} from '../../../shared/protocol/chat.js';
import { writeWorkerLog } from '../utils/write-worker-log.js';

type Logger = ReturnType<typeof createLogger>;

type CreateValidateMessageAddresseeWorkerHandlerOptions = {
  logger: Logger;
  persistedQueue: Queue<ChatPersistedJobData, unknown, string>;
};

const WORKER_NAME = 'addressee';
const MESSAGE_TYPES_WITH_OPTIONAL_ADDRESSEE = new Set<BotsMessageType>([
  BotsMessageType.MARKET_GOODS_AVAILABILITY,
  BotsMessageType.WEEKLY_QUEST_INFO,
]);

const writeSuspiciousLog = async (event: ChatEventEnvelope) => {
  await writeWorkerLog({
    workerName: WORKER_NAME,
    event,
    separator: '----------------------------------------------------------------',
    blankLineAfterSeparator: true,
  });
};

export function createValidateMessageAddresseeWorkerHandler({
  logger,
  persistedQueue,
}: CreateValidateMessageAddresseeWorkerHandlerOptions) {
  return async (job: { data: ChatValidateAddresseeJobData }) => {
    const addresseeMissing = !job.data.event.originalEvent.addressee?.trim();
    const addresseeOptionalMessageType = job.data.event.transformedEvent.messageType;
    const addresseeRequired =
      job.data.event.originalEvent.author === HOMKAS_FISHING_BOT_AUTHOR &&
      !(
        addresseeOptionalMessageType &&
        MESSAGE_TYPES_WITH_OPTIONAL_ADDRESSEE.has(addresseeOptionalMessageType as BotsMessageType)
      );
    const warnings = [...job.data.event.serviceFields.parseWarnings];

    if (addresseeRequired && addresseeMissing) {
      warnings.push('missing-addressee');
    }

    const event: ChatEventEnvelope = {
      ...job.data.event,
      transformedEvent: { ...job.data.event.transformedEvent },
      serviceFields: {
        ...job.data.event.serviceFields,
        parseWarnings: warnings,
        processedAt: new Date().toISOString(),
        worker: WORKER_NAME,
      },
    };

    if (addresseeRequired && addresseeMissing) {
      await writeSuspiciousLog(event);

      logger.warn('Detected missing addressee', {
        worker: WORKER_NAME,
        messageId: event.messageId,
        occuredAt: event.originalEvent.occuredAt,
      });
    }

    await persistedQueue.add('persist-chat-message', { event });

    logger.info('Validated chat addressee', {
      worker: WORKER_NAME,
      messageId: event.messageId,
      parseWarnings: event.serviceFields.parseWarnings,
    });
  };
}
