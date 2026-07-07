import { BotsMessageType } from './bots-message-type.js';

export const FISHING_POLICE_OLLAMA_DEADLINE_MS = 3 * 60 * 1000;
export const FISHING_POLICE_CONFIRMATION_DELAY_MS = 5_000;
export const FISHING_POLICE_MIN_RESPONSE_INTERVAL_MS = 2_000;
export const FISHING_POLICE_ANSWER_PREFIX = '!';
export const FISHING_POLICE_CONFIRMATION_JOB_NAME = 'fishing-police-confirmation';
export const FISHING_POLICE_QUESTION_JOB_NAME = 'fishing-police-question';

const fibonacci = (position: number): number => {
  if (position <= 1) {
    return 1;
  }

  let previous = 1;
  let current = 1;

  for (let index = 2; index <= position; index += 1) {
    const next = previous + current;
    previous = current;
    current = next;
  }

  return current;
};

export const getFishingPoliceRetryDelayMs = (rejectedAnswerCount: number) => {
  const safeRejectedAnswerCount = Math.max(1, Math.floor(rejectedAnswerCount));

  return FISHING_POLICE_MIN_RESPONSE_INTERVAL_MS + fibonacci(safeRejectedAnswerCount) * 1000;
};

export type FishingPoliceQuestionJobData = {
  addressee: string | null;
  deadlineAt: string;
  messageId: string;
  messageType: BotsMessageType.FISHING_POLICE;
  occuredAt: string;
  question: string;
  questionId?: number;
};

export type FishingPoliceConfirmationJobData = {
  addressee: string | null;
  deadlineAt: string;
  messageId: string;
  questionId: number;
  sentAt: string;
};

export type OllamaQuestionJobData =
  | FishingPoliceQuestionJobData
  | FishingPoliceConfirmationJobData;
