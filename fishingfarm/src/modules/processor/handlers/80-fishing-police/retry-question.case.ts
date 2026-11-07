import type { FishingPoliceQuestionsRepository } from '../../../../infra/db/index.js';
import type { FishingPoliceQuestionRow } from '../../../../infra/db/schema.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { FishingPoliceQueue } from '../../../fishing-police/fishing-police-jobs.js';
import {
  enqueueUndeliveredFishingPoliceRetry,
  rejectAttemptAndEnqueueFishingPoliceRetry,
} from '../../../fishing-police/fishing-police-retry.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

type CreateRetryFishingPoliceQuestionHandlerOptions = {
  fishingPoliceQuestionsRepository: FishingPoliceQuestionsRepository;
  logger?: Logger;
  ollamaQuestionQueue: FishingPoliceQueue;
  scheduler: Pick<MessageScheduler, 'isUndelivered'>;
};

const HANDLER_NAME = 'retry-fishing-police-question';

// A delivered answer the game ignored was wrong. One that never reached the
// chat was not, so it may go again.
const retryWaitingQuestion = async (
  question: FishingPoliceQuestionRow,
  jobIdSuffix: string,
  options: CreateRetryFishingPoliceQuestionHandlerOptions,
): Promise<void> => {
  const { fishingPoliceQuestionsRepository: repository, logger } = options;
  const retryOptions = {
    jobIdSuffix,
    queue: options.ollamaQuestionQueue,
    question,
    questionsRepository: repository,
  };
  const context = {
    addressee: question.addressee,
    messageId: question.message_id,
    questionId: question.id,
  };
  const retry = await rejectAttemptAndEnqueueFishingPoliceRetry({
    ...retryOptions,
    rejectAttempt: (): Promise<boolean> =>
      repository.markLatestSentAttemptRejected(question.id),
  });
  if (retry) {
    logger?.info('Retried fishing police question after waiting warning', {
      ...context,
      delayMs: retry.delayMs,
      jobId: retry.jobId,
    });
    return;
  }
  const resend = await enqueueUndeliveredFishingPoliceRetry({
    ...retryOptions,
    isUndelivered: (outgoingMessageId): boolean =>
      options.scheduler.isUndelivered(outgoingMessageId),
  });
  if (!resend) return;
  logger?.warn(
    'Resent an undelivered fishing police answer after waiting warning',
    { ...context, jobId: resend.jobId },
  );
};

export function createRetryFishingPoliceQuestionHandler(
  options: CreateRetryFishingPoliceQuestionHandlerOptions,
): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { addressee, messageType } = data.transformedEvent;

      if (messageType !== BotsMessageType.POLICE_CHECK_WAITING || !addressee) {
        return data;
      }

      const question =
        await options.fishingPoliceQuestionsRepository.findLatestPendingQuestionForAddressee(
          addressee,
        );

      if (!question) {
        return data;
      }

      await retryWaitingQuestion(
        question,
        `police-waiting-${question.id}-${data.messageId}`,
        options,
      );

      return data;
    },
  };
}
