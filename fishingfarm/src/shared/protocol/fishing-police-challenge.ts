import { BotsMessageType } from './bots-message-type.js';

export const FISHING_POLICE_OLLAMA_DEADLINE_MS = 3 * 60 * 1000;
export const FISHING_POLICE_CONFIRMATION_DELAY_MS = 6_000;
export const FISHING_POLICE_ANSWER_PREFIX = '!';
export const FISHING_POLICE_CONFIRMATION_JOB_NAME = 'fishing-police-confirmation';
export const FISHING_POLICE_QUESTION_JOB_NAME = 'fishing-police-question';

export const getFishingPoliceRetryDelayMs = (_rejectedAnswerCount: number): number => 0;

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
