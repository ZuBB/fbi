import type { FishingPoliceQuestionsRepository } from '../../infra/db/index.js';
import {
  FISHING_POLICE_CONFIRMATION_JOB_NAME,
  type FishingPoliceConfirmationJobData,
  type OllamaQuestionJobData,
} from '../../shared/protocol/fishing-police-challenge.js';
import type { Logger } from '../../shared/services/logger.js';
import type { FishingPoliceAnswerService } from './fishing-police-answer-service.js';
import type { FishingPoliceDeterministicAnswerService } from './fishing-police-deterministic-answer-service.js';
import type { FishingPoliceQueue } from './fishing-police-jobs.js';
import {
  createFishingPoliceConfirmationJobHandler,
  createFishingPoliceQuestionJobHandler,
} from './fishing-police-question-handlers.js';

const SENT_AT_VALUE = 'sentAt';

type JobLike = { data: OllamaQuestionJobData; id?: string; name: string };
type ProcessorOptions = {
  answerService: Pick<FishingPoliceAnswerService, 'answer'>;
  deterministicAnswerService?: Pick<
    FishingPoliceDeterministicAnswerService,
    'answer'
  >;
  delayAnswer?: () => Promise<void>;
  enqueueOutgoingMessage: (
    message: string,
    addressee: string,
  ) => Promise<string | void>;
  isOwnPlayer: (addressee: string | null) => boolean;
  logger: Logger;
  now?: () => Date;
  ollamaQuestionQueue: FishingPoliceQueue;
  questionsRepository: FishingPoliceQuestionsRepository;
};

const isConfirmationJobData = (
  data: OllamaQuestionJobData,
): data is FishingPoliceConfirmationJobData => SENT_AT_VALUE in data;

export function createFishingPoliceQuestionProcessor({
  now = (): Date => new Date(),
  delayAnswer = (): Promise<void> => Promise.resolve(),
  ollamaQuestionQueue,
  ...options
}: ProcessorOptions): (job: JobLike) => Promise<void> {
  const dependencies = {
    ...options,
    delayAnswer,
    now,
    queue: ollamaQuestionQueue,
  };
  const handleQuestion = createFishingPoliceQuestionJobHandler(dependencies);
  const handleConfirmation =
    createFishingPoliceConfirmationJobHandler(dependencies);
  return async (job): Promise<void> => {
    if (
      job.name === FISHING_POLICE_CONFIRMATION_JOB_NAME ||
      isConfirmationJobData(job.data)
    ) {
      await handleConfirmation(job.data as FishingPoliceConfirmationJobData);
      return;
    }
    await handleQuestion(job.data);
  };
}
