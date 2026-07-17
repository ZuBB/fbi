import type { FishingPoliceQuestionsRepository } from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  FISHING_POLICE_QUESTION_JOB_NAME,
  getFishingPoliceRetryDelayMs,
  type FishingPoliceQuestionJobData,
} from '../../../../shared/protocol/fishing-police-challenge.js';
import type { LoggerInstance } from '../../../../shared/services/logger.js';
import type { MessageHandler, MessageHandlerResult } from '../_handler.interface.js';

type OllamaQuestionQueue = {
  add(
    name: string,
    data: FishingPoliceQuestionJobData,
    options: { delay?: number; jobId: string },
  ): Promise<unknown>;
};

type CreateRetryFishingPoliceQuestionHandlerOptions = {
  fishingPoliceQuestionsRepository: FishingPoliceQuestionsRepository;
  logger?: LoggerInstance;
  ollamaQuestionQueue: OllamaQuestionQueue;
};

const HANDLER_NAME = 'retry-fishing-police-question';
const safeJobIdPart = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, '-');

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

      const rejected = await fishingPoliceQuestionsRepository
        .markLatestSentAttemptRejected(question.id);

      if (!rejected) {
        return data;
      }

      const rejectedAnswerCount = fishingPoliceQuestionsRepository
        .parseAnswers(question)
        .filter((answer): boolean => answer.status === 'rejected')
        .length + 1;
      const retryDelayMs = getFishingPoliceRetryDelayMs(rejectedAnswerCount);
      const jobId = [
        'ollama-question-police-waiting',
        question.id,
        safeJobIdPart(data.messageId),
      ].join('-');

      await ollamaQuestionQueue.add(
        FISHING_POLICE_QUESTION_JOB_NAME,
        {
          addressee: question.addressee,
          deadlineAt: question.deadline_at,
          messageId: question.message_id,
          messageType: BotsMessageType.FISHING_POLICE,
          occuredAt: question.asked_at,
          question: question.question,
          questionId: question.id,
        },
        { delay: retryDelayMs, jobId },
      );

      logger?.info('Retried fishing police question after waiting warning', {
        addressee,
        delayMs: retryDelayMs,
        jobId,
        messageId: question.message_id,
        questionId: question.id,
      });

      return data;
    },
  };
}
