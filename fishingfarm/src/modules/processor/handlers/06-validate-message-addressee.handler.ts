import { isFishingBotName } from '../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import { writeWorkerLog } from '../utils/write-worker-log.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const HANDLER_NAME = 'addressee';
const MESSAGE_TYPES_WITH_OPTIONAL_ADDRESSEE = new Set<BotsMessageType>([
  BotsMessageType.GOODS_AVAILABILITY,
  BotsMessageType.WEEKLY_QUEST_INFO,
  BotsMessageType.WEATHER,
  BotsMessageType.PROBABLE_FISH_DURING_NIGHT,
  BotsMessageType.PROBABLE_FISH_DURING_DAY,
  BotsMessageType.DAILY_QUEST_OPTIONS,
  BotsMessageType.TWO_DAY_EVENT,
  BotsMessageType.TOP_FUR_EARNERS,
  BotsMessageType.GUILD,
  BotsMessageType.SEA_MONSTER,
  BotsMessageType.APP_RESTARTING,
  BotsMessageType.APP_RESTARTED,
  BotsMessageType.DAILY_CUP_AUTO_STATUS,
  BotsMessageType.DAILY_CUP_MANUAL_STATUS,
  BotsMessageType.WEEKLY_CUP_STATUS,
]);

const writeSuspiciousLog = async (event: MessageEventEnvelope): Promise<void> => {
  await writeWorkerLog(HANDLER_NAME, event);
};

export const validateMessageAddresseeHandler: MessageHandler = {
  name: HANDLER_NAME,
  async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
    const { transformedEvent: { addressee, messageType, author } } = data;

    const isAuthorBot = isFishingBotName(author);
    const addresseeRequired = !MESSAGE_TYPES_WITH_OPTIONAL_ADDRESSEE.has(messageType!);

    if (isAuthorBot && addresseeRequired && !addressee) {
      await writeSuspiciousLog(data);
    }

    return data;
  },
};
