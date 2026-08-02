import type { FishingPoliceQuestionsRepository } from '../../infra/db/index.js';
import type { FishingPoliceQuestionRow } from '../../infra/db/schema.js';
import {
  enqueueFishingPoliceRetry,
  type FishingPoliceQueue,
} from './fishing-police-jobs.js';

const REJECTED_VALUE = 'rejected';

type RetryOptions = {
  jobIdSuffix: string;
  queue: FishingPoliceQueue;
  question: FishingPoliceQuestionRow;
  questionsRepository: FishingPoliceQuestionsRepository;
  rejectAttempt(): Promise<boolean>;
};

export const rejectAttemptAndEnqueueFishingPoliceRetry = async (
  options: RetryOptions,
): Promise<{ delayMs: number; jobId: string } | null> => {
  if (!(await options.rejectAttempt())) return null;
  const rejectedAnswerCount =
    options.questionsRepository
      .parseAnswers(options.question)
      .filter((answer): boolean => answer.status === REJECTED_VALUE).length + 1;
  return enqueueFishingPoliceRetry({
    queue: options.queue,
    question: options.question,
    rejectedAnswerCount,
    jobIdSuffix: options.jobIdSuffix,
  });
};
