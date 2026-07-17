import type { FishingPoliceQuestionsRepository } from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { LoggerInstance } from '../../../../shared/services/logger.js';
import type { MessageHandler, MessageHandlerResult } from '../_handler.interface.js';

type CreateCloseFishingPoliceQuestionHandlerOptions = {
  fishingPoliceQuestionsRepository: FishingPoliceQuestionsRepository;
  logger?: LoggerInstance;
};

const HANDLER_NAME = 'close-fishing-police-question';

export function createCloseFishingPoliceQuestionHandler(
  params: CreateCloseFishingPoliceQuestionHandlerOptions
): MessageHandler {
  const { fishingPoliceQuestionsRepository } = params;

  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { addressee, messageType } = data.transformedEvent;

      if (messageType === BotsMessageType.POLICE_CHECK_PASSED && addressee) {
        await fishingPoliceQuestionsRepository
          .markLatestPendingQuestionAnsweredForAddressee(addressee, data.occuredAt);
      }

      return data;
    },
  };
}
