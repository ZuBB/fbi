import type { FishingPoliceQuestionsRepository } from '../../infra/db/index.js';
import type { FishingPoliceQuestionRow } from '../../infra/db/schema.js';
import {
  enqueueFishingPoliceRetry,
  type FishingPoliceQueue,
} from './fishing-police-jobs.js';

const REJECTED_VALUE = 'rejected';
const QUEUED_VALUE = 'queued';

type RetryOptions = {
  jobIdSuffix: string;
  queue: FishingPoliceQueue;
  question: FishingPoliceQuestionRow;
  questionsRepository: FishingPoliceQuestionsRepository;
  rejectAttempt(): Promise<boolean>;
};

type UndeliveredRetryOptions = Omit<RetryOptions, 'rejectAttempt'> & {
  isUndelivered(outgoingMessageId: string): boolean;
};

const countRejectedAnswers = (
  questionsRepository: FishingPoliceQuestionsRepository,
  question: FishingPoliceQuestionRow,
): number =>
  questionsRepository
    .parseAnswers(question)
    .filter((answer): boolean => answer.status === REJECTED_VALUE).length;

export const rejectAttemptAndEnqueueFishingPoliceRetry = async (
  options: RetryOptions,
): Promise<{ delayMs: number; jobId: string } | null> => {
  if (!(await options.rejectAttempt())) return null;
  return enqueueFishingPoliceRetry({
    queue: options.queue,
    question: options.question,
    rejectedAnswerCount:
      countRejectedAnswers(options.questionsRepository, options.question) + 1,
    jobIdSuffix: options.jobIdSuffix,
  });
};

// The latest answer never reached the chat, so it was not wrong and may be
// chosen again.
export const enqueueUndeliveredFishingPoliceRetry = async (
  options: UndeliveredRetryOptions,
): Promise<{ delayMs: number; jobId: string } | null> => {
  const latest = options.questionsRepository
    .parseAnswers(options.question)
    .at(-1);
  const outgoingMessageId = latest?.outgoingMessageId;
  if (latest?.status !== QUEUED_VALUE || !outgoingMessageId) return null;
  if (!options.isUndelivered(outgoingMessageId)) return null;
  const marked = await options.questionsRepository.markQueuedAttemptUndelivered(
    options.question.id,
    outgoingMessageId,
  );
  if (!marked) return null;
  return enqueueFishingPoliceRetry({
    queue: options.queue,
    question: options.question,
    rejectedAnswerCount: countRejectedAnswers(
      options.questionsRepository,
      options.question,
    ),
    jobIdSuffix: options.jobIdSuffix,
  });
};
