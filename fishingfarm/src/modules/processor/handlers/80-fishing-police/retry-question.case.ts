import type { FishingPoliceQuestionsRepository } from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { FishingPoliceQueue } from '../../../fishing-police/fishing-police-jobs.js';
import { rejectAttemptAndEnqueueFishingPoliceRetry } from '../../../fishing-police/fishing-police-retry.js';
import type { LoggerInstance } from '../../../../shared/services/logger.js';
import type { MessageHandler, MessageHandlerResult } from '../_handler.interface.js';

type CreateRetryFishingPoliceQuestionHandlerOptions = {
  fishingPoliceQuestionsRepository: FishingPoliceQuestionsRepository;
  logger?: LoggerInstance;
  ollamaQuestionQueue: FishingPoliceQueue;
};

const HANDLER_NAME = 'retry-fishing-police-question';

export function createRetryFishingPoliceQuestionHandler({
  fishingPoliceQuestionsRepository,
  logger,
  ollamaQuestionQueue,
}: CreateRetryFishingPoliceQuestionHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { addressee, messageType } = data.transformedEvent;

      if (messageType !== BotsMessageType.POLICE_CHECK_WAITING || !addressee) {
        return data;
      }

      const question = await fishingPoliceQuestionsRepository
        .findLatestPendingQuestionForAddressee(addressee);

      if (!question) {
        return data;
      }

      const retry = await rejectAttemptAndEnqueueFishingPoliceRetry({
        jobIdSuffix: `police-waiting-${question.id}-${data.messageId}`,
        queue: ollamaQuestionQueue,
        question,
        questionsRepository: fishingPoliceQuestionsRepository,
        rejectAttempt: (): Promise<boolean> => fishingPoliceQuestionsRepository
          .markLatestSentAttemptRejected(question.id),
      });
      if (!retry) return data;

      logger?.info({
        event: 'police.question_retried',
        addressee,
        delayMs: retry.delayMs,
        jobId: retry.jobId,
        messageId: question.message_id,
        questionId: question.id,
      }, 'Retried fishing police question after waiting warning');

      return data;
    },
  };
}
