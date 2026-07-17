import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import { writeWorkerLog } from '../utils/write-worker-log.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const HANDLER_NAME = 'author';

const writeDiscardLog = async (event: MessageEventEnvelope): Promise<void> => {
  await writeWorkerLog(HANDLER_NAME, event);
};

export const validateMessageAuthorHandler: MessageHandler = {
  name: HANDLER_NAME,
  async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
    const author = data.transformedEvent.author?.trim();

    if (!author) {
      await writeDiscardLog(data);
      return null;
    }

    return data;
  },
};
