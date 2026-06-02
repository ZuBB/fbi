import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Queue } from 'bullmq';

import { HOMKAS_FISHING_BOT_AUTHOR } from '../../../shared/config/chat.js';
import { createLogger } from '../../../shared/logging/logger.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type {
  ChatEventEnvelope,
  ChatPersistedJobData,
  ChatValidateAddresseeJobData,
} from '../../../shared/protocol/chat.js';

type Logger = ReturnType<typeof createLogger>;

type CreateValidateMessageAddresseeWorkerHandlerOptions = {
  logger: Logger;
  persistedQueue: Queue<ChatPersistedJobData, unknown, string>;
};

const WORKER_NAME = 'addressee';
const WORKER_LOG_DIR = path.resolve(process.cwd(), 'logs', WORKER_NAME);

const toDiscardLogFilename = (occuredAt: string) =>
  `${occuredAt.replace(/[:/\\]/g, '-')}.log`;

const writeSuspiciousLog = async (event: ChatEventEnvelope) => {
  await mkdir(WORKER_LOG_DIR, { recursive: true });

  const { nodeHTML, ...originalEventWithoutNodeHtml } = event.originalEvent;
  const logPayload = {
    ...event,
    originalEvent: originalEventWithoutNodeHtml,
  };
  const filePath = path.join(
    WORKER_LOG_DIR,
    toDiscardLogFilename(event.originalEvent.occuredAt),
  );

  await writeFile(
    filePath,
    `${JSON.stringify(logPayload, null, 2)}\n\n----\n${nodeHTML}\n`,
    'utf8',
  );
};

export function createValidateMessageAddresseeWorkerHandler({
  logger,
  persistedQueue,
}: CreateValidateMessageAddresseeWorkerHandlerOptions) {
  return async (job: { data: ChatValidateAddresseeJobData }) => {
    const addresseeMissing = !job.data.event.originalEvent.addressee?.trim();
    const marketMessage =
      job.data.event.transformedEvent.messageType === BotsMessageType.MARKET;
    const addresseeRequired =
      job.data.event.originalEvent.author === HOMKAS_FISHING_BOT_AUTHOR &&
      !marketMessage;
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
