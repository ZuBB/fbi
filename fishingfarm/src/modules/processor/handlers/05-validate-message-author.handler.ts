import { createLogger } from '../../../shared/services/logger.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import { writeWorkerLog } from '../utils/write-worker-log.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const HANDLER_NAME = 'author';
const logger = createLogger(`processor:${HANDLER_NAME}`);

const writeDiscardLog = async (event: MessageEventEnvelope) => {
  await writeWorkerLog(HANDLER_NAME, event);
};

const getParseWarnings = (event: MessageEventEnvelope) => {
  const warnings: string[] = [];
  const { transformedEvent } = event;

  if (!transformedEvent.author?.trim()) {
    warnings.push('missing-author');
  }

  if (!transformedEvent.message.trim()) {
    warnings.push('missing-message');
  }

  if (
    transformedEvent.messageType &&
    transformedEvent.messageType === transformedEvent.message &&
    !transformedEvent.addressee
  ) {
    warnings.push('suspicious-message-type');
  }

  return warnings;
};

export const validateMessageAuthorHandler: MessageHandler = {
  name: HANDLER_NAME,
  async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
    const author = data.transformedEvent.author?.trim();

    if (!author) {
      await writeDiscardLog(data);

      logger.warn('Discarded chat message with missing author', {
        handler: HANDLER_NAME,
        messageId: data.messageId,
      });

      return null;
    }

    return data;
  },
};
