import type { FishingPoliceQuestionsRepository } from '../../../../infra/db/index.js';
import { runtimeConfig } from '../../../../shared/config/runtime.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const FISHING_POLICE_VALUE = 'fishing-police';

type CreateCloseFishingPoliceQuestionHandlerOptions = {
  fishingPoliceQuestionsRepository: FishingPoliceQuestionsRepository;
  logger?: Logger;
  scheduler: MessageScheduler;
};

const HANDLER_NAME = 'close-fishing-police-question';

export function createCloseFishingPoliceQuestionHandler(
  params: CreateCloseFishingPoliceQuestionHandlerOptions,
): MessageHandler {
  const { fishingPoliceQuestionsRepository, scheduler } = params;

  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { addressee, messageType } = data.transformedEvent;

      if (messageType === BotsMessageType.POLICE_CHECK_PASSED && addressee) {
        await fishingPoliceQuestionsRepository.markLatestPendingQuestionAnsweredForAddressee(
          addressee,
          data.occuredAt,
        );
      } else if (
        messageType === BotsMessageType.POLICE_CHECK_MISSED &&
        addressee
      ) {
        await fishingPoliceQuestionsRepository.markLatestPendingQuestionFailedForAddressee(
          addressee,
          data.occuredAt,
        );
      } else {
        return data;
      }

      if (addressee === `@${runtimeConfig.chatter.senderUsername}`) {
        await scheduler.resume(FISHING_POLICE_VALUE);
      }

      return data;
    },
  };
}
