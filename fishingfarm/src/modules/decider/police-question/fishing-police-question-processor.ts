import type { JobsOptions } from 'bullmq';

import type { FishingPoliceQuestionsRepository } from '../../../infra/db/index.js';
import { runtimeConfig } from '../../../shared/config/runtime.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import {
  FISHING_POLICE_CONFIRMATION_DELAY_MS,
  FISHING_POLICE_CONFIRMATION_JOB_NAME,
  FISHING_POLICE_QUESTION_JOB_NAME,
  getFishingPoliceRetryDelayMs,
  type FishingPoliceConfirmationJobData,
  type FishingPoliceQuestionJobData,
  type OllamaQuestionJobData,
} from '../../../shared/protocol/fishing-police-challenge.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { FishingPoliceDeterministicAnswerService } from './fishing-police-deterministic-answer-service.js';
import type { FishingPoliceAnswerService } from './fishing-police-answer-service.js';

type QueueLike = {
  add(
    name: string,
    data: OllamaQuestionJobData,
    options: JobsOptions & { jobId: string },
  ): Promise<unknown>;
};

type JobLike = {
  data: OllamaQuestionJobData;
  id?: string;
  name: string;
};

type CreateFishingPoliceQuestionProcessorOptions = {
  answerService: Pick<FishingPoliceAnswerService, 'answer'>;
  deterministicAnswerService?: Pick<FishingPoliceDeterministicAnswerService, 'answer'>;
  enqueueOutgoingMessage: (message: string) => Promise<string | void>;
  logger: LoggerInstance;
  now?: () => Date;
  ollamaQuestionQueue: QueueLike;
  questionsRepository: FishingPoliceQuestionsRepository;
};

const ownAddressee = `@${runtimeConfig.chatter.senderUsername}`;

const toIso = (date: Date): string => date.toISOString();

const isExpired = (deadlineAt: string, now: Date): boolean => {
  return now.getTime() > new Date(deadlineAt).getTime();
};

const toSafeJobIdPart = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, '-');

const isConfirmationJobData = (
  data: OllamaQuestionJobData,
): data is FishingPoliceConfirmationJobData => {
  return 'sentAt' in data;
};

export function createFishingPoliceQuestionProcessor({
  answerService,
  deterministicAnswerService,
  enqueueOutgoingMessage,
  logger,
  now = (): Date => new Date(),
  ollamaQuestionQueue,
  questionsRepository,
}: CreateFishingPoliceQuestionProcessorOptions): (job: JobLike) => Promise<void> {
  const markFailedIfExpired = async (questionId: number, deadlineAt: string): Promise<boolean> => {
    const currentTime = now();

    if (!isExpired(deadlineAt, currentTime)) {
      return false;
    }

    await questionsRepository.markFailed(questionId, toIso(currentTime));

    logger.warn('Marked expired fishing police question as failed', {
      questionId,
      deadlineAt,
    });

    return true;
  };

  const enqueueRetry = async (
    question: FishingPoliceQuestionJobData & { questionId: number },
    delay: number,
  ): Promise<void> => {
    const timestamp = toSafeJobIdPart(toIso(now()));

    await ollamaQuestionQueue.add(
      FISHING_POLICE_QUESTION_JOB_NAME,
      question,
      {
        delay,
        jobId: `ollama-question-retry-${question.questionId}-${timestamp}`,
      },
    );
  };

  const handleConfirmationJob = async (data: FishingPoliceConfirmationJobData): Promise<void> => {
    const question = await questionsRepository.findQuestionById(data.questionId);

    if (!question || question.status !== 'pending') {
      return;
    }

    if (await markFailedIfExpired(question.id, question.deadline_at)) {
      return;
    }

    const rejected = await questionsRepository.markSentAttemptRejected(
      question.id,
      data.sentAt,
    );

    if (!rejected) {
      return;
    }

    const rejectedAnswerCount = questionsRepository
      .parseAnswers(question)
      .filter((answer): boolean => answer.status === 'rejected')
      .length + 1;
    const retryDelayMs = getFishingPoliceRetryDelayMs(rejectedAnswerCount);

    await enqueueRetry({
      addressee: question.addressee,
      deadlineAt: question.deadline_at,
      messageId: question.message_id,
      messageType: BotsMessageType.FISHING_POLICE,
      occuredAt: question.asked_at,
      question: question.question,
      questionId: question.id,
    }, retryDelayMs);

    logger.info('Retried fishing police question after missing confirmation', {
      delayMs: retryDelayMs,
      messageId: question.message_id,
      questionId: question.id,
      sentAt: data.sentAt,
    });
  };

  const resolveQuestionAnswer = async (
    question: string,
    rejectedAnswers: string[],
  ): Promise<string> => {
    const deterministicAnswer = await (
      deterministicAnswerService?.answer(question, rejectedAnswers) ?? null
    );

    if (
      deterministicAnswer &&
      !rejectedAnswers.includes(deterministicAnswer.answer)
    ) {
      return deterministicAnswer.answer;
    }

    return answerService.answer(question, rejectedAnswers);
  };

  const handleQuestionJob = async (data: FishingPoliceQuestionJobData): Promise<void> => {
    const question = data.questionId
      ? await questionsRepository.findQuestionById(data.questionId)
      : await questionsRepository.createQuestion({
          addressee: data.addressee,
          asked_at: data.occuredAt,
          deadline_at: data.deadlineAt,
          message_id: data.messageId,
          question: data.question,
        });

    if (!question || question.status !== 'pending') {
      return;
    }

    if (await markFailedIfExpired(question.id, question.deadline_at)) {
      return;
    }

    const rejectedAnswers = questionsRepository
      .parseAnswers(question)
      .filter((answer): boolean => answer.status === 'rejected')
      .map((answer): string => answer.answer);
    const answer = await resolveQuestionAnswer(question.question, rejectedAnswers);

    if (rejectedAnswers.includes(answer)) {
      throw new Error(`Fishing police answer was already rejected: ${answer}`);
    }

    const computedAt = toIso(now());

    if (question.addressee !== ownAddressee) {
      await questionsRepository.appendAnswerAttempt(question.id, {
        answer,
        computedAt,
        status: 'computed',
      });

      logger.info('Computed fishing police answer for another player', {
        addressee: question.addressee,
        answer,
        messageId: question.message_id,
        questionId: question.id,
      });
      return;
    }

    const outgoingMessageId = await enqueueOutgoingMessage(answer);

    const sentAt = outgoingMessageId ? undefined : toIso(now());

    await questionsRepository.appendAnswerAttempt(question.id, {
      answer,
      computedAt,
      outgoingMessageId: outgoingMessageId ?? undefined,
      sentAt,
      status: outgoingMessageId ? 'queued' : 'sent',
    });

    if (!outgoingMessageId && sentAt) {
      await ollamaQuestionQueue.add(
        FISHING_POLICE_CONFIRMATION_JOB_NAME,
        {
          addressee: question.addressee,
          deadlineAt: question.deadline_at,
          messageId: question.message_id,
          questionId: question.id,
          sentAt,
        },
        {
          delay: FISHING_POLICE_CONFIRMATION_DELAY_MS,
          jobId: `ollama-confirmation-${question.id}-${toSafeJobIdPart(sentAt)}`,
        },
      );
    }

    logger.info('Answered fishing police question attempt', {
      answer,
      messageId: question.message_id,
      questionId: question.id,
    });
  };

  return async (job: JobLike): Promise<void> => {
    if (
      job.name === FISHING_POLICE_CONFIRMATION_JOB_NAME ||
      isConfirmationJobData(job.data)
    ) {
      await handleConfirmationJob(job.data as FishingPoliceConfirmationJobData);
      return;
    }

    await handleQuestionJob(job.data);
  };
}
