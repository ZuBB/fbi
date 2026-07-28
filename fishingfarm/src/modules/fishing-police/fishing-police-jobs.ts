import type { JobsOptions } from 'bullmq';

const REPLACEMENT_SEPARATOR = '-';


import type { FishingPoliceQuestionRow } from '../../infra/db/schema.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import {
  FISHING_POLICE_CONFIRMATION_DELAY_MS,
  FISHING_POLICE_CONFIRMATION_JOB_NAME,
  FISHING_POLICE_QUESTION_JOB_NAME,
  getFishingPoliceRetryDelayMs,
  type FishingPoliceConfirmationJobData,
  type FishingPoliceQuestionJobData,
  type OllamaQuestionJobData,
} from '../../shared/protocol/fishing-police-challenge.js';

export type FishingPoliceQueue = {
  add(
    name: string,
    data: OllamaQuestionJobData,
    options: JobsOptions & { jobId: string },
  ): Promise<unknown>;
};

export const toSafeFishingPoliceJobIdPart = (value: string): string => {
  return value.replace(/[^A-Za-z0-9_-]/g, REPLACEMENT_SEPARATOR);
};

export const toFishingPoliceQuestionJobData = (
  question: FishingPoliceQuestionRow,
): FishingPoliceQuestionJobData => ({
  addressee: question.addressee,
  deadlineAt: question.deadline_at,
  messageId: question.message_id,
  messageType: BotsMessageType.FISHING_POLICE,
  occuredAt: question.asked_at,
  question: question.question,
  questionId: question.id,
});

export const enqueueFishingPoliceConfirmation = async (
  queue: FishingPoliceQueue,
  data: FishingPoliceConfirmationJobData,
): Promise<void> => {
  await queue.add(FISHING_POLICE_CONFIRMATION_JOB_NAME, data, {
    delay: FISHING_POLICE_CONFIRMATION_DELAY_MS,
    jobId: `ollama-confirmation-${data.questionId}-${toSafeFishingPoliceJobIdPart(data.sentAt)}`,
  });
};

export const enqueueFishingPoliceRetry = async (options: {
  queue: FishingPoliceQueue;
  question: FishingPoliceQuestionRow;
  rejectedAnswerCount: number;
  jobIdSuffix: string;
}): Promise<{ delayMs: number; jobId: string }> => {
  const delayMs = getFishingPoliceRetryDelayMs(options.rejectedAnswerCount);
  const jobId = `ollama-question-${toSafeFishingPoliceJobIdPart(options.jobIdSuffix)}`;
  await options.queue.add(
    FISHING_POLICE_QUESTION_JOB_NAME,
    toFishingPoliceQuestionJobData(options.question),
    { delay: delayMs, jobId },
  );
  return { delayMs, jobId };
};
