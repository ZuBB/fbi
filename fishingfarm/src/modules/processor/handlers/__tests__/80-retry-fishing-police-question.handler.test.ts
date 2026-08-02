import { describe, expect, test } from 'bun:test';

import type { FishingPoliceQuestionsRepository } from '../../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { createRetryFishingPoliceQuestionHandler } from '../80-fishing-police/retry-question.case.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  messageType: BotsMessageType | null,
  addressee = '@gazdazubb',
): MessageEventEnvelope => ({
  messageId: 'warning-message-1',
  occuredAt: '2026-07-07T03:06:08.079Z',
  originalEvent: {
    channel: channelName,
    tags: {},
    message: '⚠️ @gazdazubb, інспектор чекає відповіді! Залишилось ~2 хв! 🚔',
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee,
    messageTypeString: '⚠️',
    messageType,
    message: 'інспектор чекає відповіді! Залишилось ~2 хв! 🚔',
    meaning: null,
  },
});

describe('80 fishing police: retry question', () => {
  test('rejects latest sent attempt and enqueues delayed retry on waiting warning', async () => {
    const jobs: unknown[] = [];
    const rejectedQuestions: number[] = [];
    const answers = [
      {
        answer: '!16',
        computedAt: '2026-07-07T03:05:07.000Z',
        sentAt: '2026-07-07T03:05:07.000Z',
        status: 'sent',
      },
    ];
    const handler = createRetryFishingPoliceQuestionHandler({
      fishingPoliceQuestionsRepository: {
        async findLatestPendingQuestionForAddressee(addressee: string) {
          expect(addressee).toBe('@gazdazubb');

          return {
            addressee: '@gazdazubb',
            answers: JSON.stringify(answers),
            asked_at: '2026-07-07T03:05:06.530Z',
            deadline_at: '2026-07-07T03:08:06.530Z',
            id: 7,
            message_id: 'question-message-1',
            question: 'Скільки буде 9 додати 7?',
          };
        },
        async markLatestSentAttemptRejected(questionId: number) {
          rejectedQuestions.push(questionId);
          return true;
        },
        parseAnswers() {
          return answers;
        },
      } as unknown as FishingPoliceQuestionsRepository,
      ollamaQuestionQueue: {
        async add(name, data, options) {
          jobs.push({ name, data, options });
        },
      },
    });

    await handler.handle(createEnvelope(BotsMessageType.POLICE_CHECK_WAITING));

    expect(rejectedQuestions).toEqual([7]);
    expect(jobs).toMatchObject([
      {
        name: 'fishing-police-question',
        data: {
          addressee: '@gazdazubb',
          deadlineAt: '2026-07-07T03:08:06.530Z',
          messageId: 'question-message-1',
          messageType: BotsMessageType.FISHING_POLICE,
          occuredAt: '2026-07-07T03:05:06.530Z',
          question: 'Скільки буде 9 додати 7?',
          questionId: 7,
        },
      },
    ]);
    expect(
      (jobs[0] as { options: { delay: number; jobId: string } }).options,
    ).toMatchObject({
      delay: 0,
    });
    expect(
      (jobs[0] as { options: { jobId: string } }).options.jobId,
    ).not.toContain(':');
  });

  test('does not retry when warning has no pending sent attempt', async () => {
    const jobs: unknown[] = [];
    const handler = createRetryFishingPoliceQuestionHandler({
      fishingPoliceQuestionsRepository: {
        async findLatestPendingQuestionForAddressee() {
          return {
            id: 7,
          };
        },
        async markLatestSentAttemptRejected() {
          return false;
        },
      } as unknown as FishingPoliceQuestionsRepository,
      ollamaQuestionQueue: {
        async add(name, data, options) {
          jobs.push({ name, data, options });
        },
      },
    });

    await handler.handle(createEnvelope(BotsMessageType.POLICE_CHECK_WAITING));

    expect(jobs).toEqual([]);
  });
});
