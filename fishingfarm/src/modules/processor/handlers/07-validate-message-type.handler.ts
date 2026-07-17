import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import { writeWorkerLog } from '../utils/write-worker-log.js';
import { isFishingBotName } from '../../../shared/constants/chat.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const HANDLER_NAME = 'message-type';

const writeUnknownTypeLog = async (event: MessageEventEnvelope): Promise<void> => {
  await writeWorkerLog(HANDLER_NAME, event);
};

export const validateMessageTypeHandler: MessageHandler = {
  name: HANDLER_NAME,
  async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
    const { transformedEvent: { messageType, author } } = data;

    const case1 = messageType === BotsMessageType.UNKNOWN_TYPE;
    const case2 = messageType === BotsMessageType.MISSING_TYPE;

    if (isFishingBotName(author) && (case1 || case2)) {
      await writeUnknownTypeLog(data);
    }

    return data;
  },
};
