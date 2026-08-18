import { runtimeConfig } from '../../../../shared/config/runtime.js';
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../../../shared/constants/time.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  FISHING_POLICE_OLLAMA_DEADLINE_MS,
  FISHING_POLICE_QUESTION_JOB_NAME,
  type FishingPoliceQuestionJobData,
} from '../../../../shared/protocol/fishing-police-challenge.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const FISHING_POLICE_VALUE = 'fishing-police';

type OllamaQuestionQueue = {
  add(
    name: string,
    data: FishingPoliceQuestionJobData,
    options: { jobId: string },
  ): Promise<unknown>;
};

type CreateEnqueueOllamaQuestionHandlerOptions = {
  logger?: Logger;
  ollamaQuestionQueue: OllamaQuestionQueue;
  scheduler: MessageScheduler;
};

const HANDLER_NAME = 'enqueue-ollama-question';
const MINUTE_MS = SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND;
const DEADLINE_SUFFIX_REGEX = /\s*\((\d+)\s*хв\)\s*$/u;

const getDeadlineAt = (occuredAt: string, deadlineMs: number): string => {
  const date = new Date(occuredAt).getTime() + deadlineMs;
  return new Date(date).toISOString();
};

export const normalizeFishingPoliceQuestion = (
  message: string,
): { deadlineMs: number; question: string } => {
  const deadlineMatch = message.match(DEADLINE_SUFFIX_REGEX);
  const deadlineMs = deadlineMatch
    ? Number(deadlineMatch[1]) * MINUTE_MS
    : FISHING_POLICE_OLLAMA_DEADLINE_MS;

  return {
    deadlineMs,
    question: message.replace(DEADLINE_SUFFIX_REGEX, '').trim(),
  };
};

export function createEnqueueOllamaQuestionHandler({
  logger,
  ollamaQuestionQueue,
  scheduler,
}: CreateEnqueueOllamaQuestionHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { addressee, message, messageType } = data.transformedEvent;

      if (messageType !== BotsMessageType.FISHING_POLICE) {
        return data;
      }

      const normalizedQuestion = normalizeFishingPoliceQuestion(message);
      const deadlineAt = getDeadlineAt(
        data.occuredAt,
        normalizedQuestion.deadlineMs,
      );
      const jobId = `ollama-question-${data.messageId}`;

      const isOwnQuestion =
        addressee === `@${runtimeConfig.chatter.senderUsername}`;
      if (isOwnQuestion) {
        await scheduler.pauseUntil(FISHING_POLICE_VALUE, new Date(deadlineAt));
      }
      try {
        await ollamaQuestionQueue.add(
          FISHING_POLICE_QUESTION_JOB_NAME,
          {
            addressee,
            deadlineAt,
            messageId: data.messageId,
            messageType: BotsMessageType.FISHING_POLICE,
            occuredAt: data.occuredAt,
            question: normalizedQuestion.question,
          },
          { jobId },
        );
      } catch (error) {
        if (isOwnQuestion) await scheduler.resume(FISHING_POLICE_VALUE);
        throw error;
      }

      logger?.info('Enqueued Ollama question', {
        deadlineAt,
        jobId,
        messageId: data.messageId,
      });

      return data;
    },
  };
}
