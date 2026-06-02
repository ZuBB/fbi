import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Queue } from 'bullmq';

import { createLogger } from '../../../shared/logging/logger.js';
import type {
  ChatDecipherMessageTypeJobData,
  ChatEventEnvelope,
  ChatValidateJobData,
} from '../../../shared/protocol/chat.js';

type Logger = ReturnType<typeof createLogger>;

type CreateValidateMessageAuthorWorkerHandlerOptions = {
  logger: Logger;
  decipherMessageTypeQueue: Queue<ChatDecipherMessageTypeJobData, unknown, string>;
};

const WORKER_NAME = 'author';
const WORKER_LOG_DIR = path.resolve(process.cwd(), 'logs', WORKER_NAME);

const toDiscardLogFilename = (occuredAt: string) =>
  `${occuredAt.replace(/[:/\\]/g, '-')}.log`;

const writeDiscardLog = async (event: ChatEventEnvelope) => {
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

export function createValidateMessageAuthorWorkerHandler({
  logger,
  decipherMessageTypeQueue,
}: CreateValidateMessageAuthorWorkerHandlerOptions) {
  return async (job: { data: ChatValidateJobData }) => {
    const warnings = [
      ...job.data.event.serviceFields.parseWarnings,
      ...getParseWarnings(job.data.event),
    ];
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

    if (!event.originalEvent.author?.trim()) {
      await writeDiscardLog(event);

      logger.warn('Discarded chat message with missing author', {
        worker: WORKER_NAME,
        messageId: event.messageId,
        occuredAt: event.originalEvent.occuredAt,
      });

      return;
    }

    await decipherMessageTypeQueue.add('decipher-message-type', { event });

    logger.info('Validated chat message', {
      worker: WORKER_NAME,
      messageId: event.messageId,
      parseWarnings: event.serviceFields.parseWarnings,
    });
  };
}
