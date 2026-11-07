import type { FishingPoliceQuestionsRepository } from '../../infra/db/index.js';
import type { FishingPoliceQuestionRow } from '../../infra/db/schema.js';
import type {
  FishingPoliceConfirmationJobData,
  FishingPoliceQuestionJobData,
} from '../../shared/protocol/fishing-police-challenge.js';
import type { Logger } from '../../shared/services/logger.js';
import type { FishingPoliceAnswerService } from './fishing-police-answer-service.js';
import { toFishingPoliceChatText } from './fishing-police-answer-text.js';
import type { FishingPoliceDeterministicAnswerService } from './fishing-police-deterministic-answer-service.js';
import {
  enqueueFishingPoliceConfirmation,
  type FishingPoliceQueue,
} from './fishing-police-jobs.js';
import { rejectAttemptAndEnqueueFishingPoliceRetry } from './fishing-police-retry.js';

const COMPUTED_VALUE = 'computed';
const QUEUED_VALUE = 'queued';
const SENT_VALUE = 'sent';
const PENDING_VALUE = 'pending';
const REJECTED_VALUE = 'rejected';

type HandlerDependencies = {
  answerService: Pick<FishingPoliceAnswerService, 'answer'>;
  deterministicAnswerService?: Pick<
    FishingPoliceDeterministicAnswerService,
    'answer'
  >;
  delayAnswer: () => Promise<void>;
  // Sends the answer from the addressed player's account.
  enqueueOutgoingMessage: (
    message: string,
    addressee: string,
  ) => Promise<string | void>;
  isOwnPlayer: (addressee: string | null) => boolean;
  logger: Logger;
  now: () => Date;
  queue: FishingPoliceQueue;
  questionsRepository: FishingPoliceQuestionsRepository;
};

const toIso = (date: Date): string => date.toISOString();

const markFailedIfExpired = async (
  question: FishingPoliceQuestionRow,
  dependencies: HandlerDependencies,
): Promise<boolean> => {
  const currentTime = dependencies.now();
  if (currentTime.getTime() <= new Date(question.deadline_at).getTime())
    return false;
  await dependencies.questionsRepository.markFailed(
    question.id,
    toIso(currentTime),
  );
  dependencies.logger.warn('Marked expired fishing police question as failed', {
    questionId: question.id,
    deadlineAt: question.deadline_at,
  });
  return true;
};

const resolveQuestionAnswer = async (
  question: string,
  rejectedAnswers: string[],
  dependencies: HandlerDependencies,
): Promise<string> => {
  const deterministic = await (dependencies.deterministicAnswerService?.answer(
    question,
    rejectedAnswers,
  ) ?? null);
  if (deterministic && !rejectedAnswers.includes(deterministic.answer)) {
    return deterministic.answer;
  }
  return dependencies.answerService.answer(question, rejectedAnswers);
};

const deliverAnswer = async (
  question: FishingPoliceQuestionRow,
  answer: string,
  dependencies: HandlerDependencies,
): Promise<void> => {
  const computedAt = toIso(dependencies.now());
  const { addressee } = question;
  if (!addressee || !dependencies.isOwnPlayer(addressee)) {
    await dependencies.questionsRepository.appendAnswerAttempt(question.id, {
      answer,
      computedAt,
      status: COMPUTED_VALUE,
    });
    dependencies.logger.info(
      'Computed fishing police answer for another player',
      {
        addressee: question.addressee,
        answer,
        messageId: question.message_id,
        questionId: question.id,
      },
    );
    return;
  }
  // The attempt keeps the prefixed answer, which rejected answers compare to.
  const outgoingMessageId = await dependencies.enqueueOutgoingMessage(
    toFishingPoliceChatText(question.question, answer),
    addressee,
  );
  const sentAt = outgoingMessageId ? undefined : toIso(dependencies.now());
  await dependencies.questionsRepository.appendAnswerAttempt(question.id, {
    answer,
    computedAt,
    outgoingMessageId: outgoingMessageId ?? undefined,
    sentAt,
    status: outgoingMessageId ? QUEUED_VALUE : SENT_VALUE,
  });
  if (!outgoingMessageId && sentAt) {
    await enqueueFishingPoliceConfirmation(dependencies.queue, {
      addressee: question.addressee,
      deadlineAt: question.deadline_at,
      messageId: question.message_id,
      questionId: question.id,
      sentAt,
    });
  }
  dependencies.logger.info('Answered fishing police question attempt', {
    answer,
    messageId: question.message_id,
    questionId: question.id,
  });
};

const waitUntilDeliverable = async (
  question: FishingPoliceQuestionRow,
  dependencies: HandlerDependencies,
): Promise<FishingPoliceQuestionRow | null> => {
  if (!dependencies.isOwnPlayer(question.addressee)) return question;
  await dependencies.delayAnswer();
  const current = await dependencies.questionsRepository.findQuestionById(
    question.id,
  );
  if (!current || current.status !== PENDING_VALUE) return null;
  if (await markFailedIfExpired(current, dependencies)) return null;
  return current;
};

const loadQuestion = async (
  data: FishingPoliceQuestionJobData,
  repository: FishingPoliceQuestionsRepository,
): Promise<FishingPoliceQuestionRow> => {
  if (data.questionId) return repository.findQuestionById(data.questionId);
  return repository.createQuestion({
    addressee: data.addressee,
    asked_at: data.occuredAt,
    deadline_at: data.deadlineAt,
    message_id: data.messageId,
    question: data.question,
  });
};

export const createFishingPoliceQuestionJobHandler = (
  dependencies: HandlerDependencies,
): ((data: FishingPoliceQuestionJobData) => Promise<void>) => {
  return async (data): Promise<void> => {
    const question = await loadQuestion(data, dependencies.questionsRepository);
    if (!question || question.status !== PENDING_VALUE) return;
    if (await markFailedIfExpired(question, dependencies)) return;
    const rejectedAnswers = dependencies.questionsRepository
      .parseAnswers(question)
      .filter((answer): boolean => answer.status === REJECTED_VALUE)
      .map((answer): string => answer.answer);
    const answer = await resolveQuestionAnswer(
      question.question,
      rejectedAnswers,
      dependencies,
    );
    if (rejectedAnswers.includes(answer)) {
      throw new Error(`Fishing police answer was already rejected: ${answer}`);
    }
    const deliverableQuestion = await waitUntilDeliverable(
      question,
      dependencies,
    );
    if (!deliverableQuestion) return;
    await deliverAnswer(deliverableQuestion, answer, dependencies);
  };
};

export const createFishingPoliceConfirmationJobHandler = (
  dependencies: HandlerDependencies,
): ((data: FishingPoliceConfirmationJobData) => Promise<void>) => {
  return async (data): Promise<void> => {
    const question = await dependencies.questionsRepository.findQuestionById(
      data.questionId,
    );
    if (!question || question.status !== PENDING_VALUE) return;
    if (await markFailedIfExpired(question, dependencies)) return;
    const retry = await rejectAttemptAndEnqueueFishingPoliceRetry({
      jobIdSuffix: `retry-${question.id}-${toIso(dependencies.now())}`,
      queue: dependencies.queue,
      question,
      questionsRepository: dependencies.questionsRepository,
      rejectAttempt: (): Promise<boolean> =>
        dependencies.questionsRepository.markSentAttemptRejected(
          question.id,
          data.sentAt,
        ),
    });
    if (!retry) return;
    dependencies.logger.info(
      'Retried fishing police question after missing confirmation',
      {
        delayMs: retry.delayMs,
        messageId: question.message_id,
        questionId: question.id,
        sentAt: data.sentAt,
      },
    );
  };
};
