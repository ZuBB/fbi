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
      scheduler: { isUndelivered: (): boolean => false },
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

  test('does not retry while the latest answer is still being delivered', async () => {
    const jobs: unknown[] = [];
    const answers = [
      {
        answer: '!вугор',
        computedAt: '2026-07-07T03:05:09.000Z',
        outgoingMessageId: 'out:12',
        status: 'queued',
      },
    ];
    const handler = createRetryFishingPoliceQuestionHandler({
      fishingPoliceQuestionsRepository: {
        async findLatestPendingQuestionForAddressee() {
          return { answers: JSON.stringify(answers), id: 7 };
        },
        async markLatestSentAttemptRejected() {
          return false;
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
      scheduler: { isUndelivered: (): boolean => false },
    });

    await handler.handle(createEnvelope(BotsMessageType.POLICE_CHECK_WAITING));

    expect(jobs).toEqual([]);
  });

  test('resends an answer that never reached the chat without rejecting it', async () => {
    const jobs: unknown[] = [];
    const undelivered: unknown[] = [];
    const answers = [
      {
        answer: '!вугор',
        computedAt: '2026-07-07T03:05:09.000Z',
        outgoingMessageId: 'out:12',
        status: 'queued',
      },
    ];
    const handler = createRetryFishingPoliceQuestionHandler({
      fishingPoliceQuestionsRepository: {
        async findLatestPendingQuestionForAddressee() {
          return {
            addressee: '@gazdazubb',
            answers: JSON.stringify(answers),
            asked_at: '2026-07-07T03:05:06.530Z',
            deadline_at: '2026-07-07T03:08:06.530Z',
            id: 7,
            message_id: 'question-message-1',
            question:
              'перевірка кмітливості! Розбери слово «гуовр» — які букви переплутані? Відповідь: !<слово>',
          };
        },
        async markLatestSentAttemptRejected() {
          return false;
        },
        async markQueuedAttemptUndelivered(
          questionId: number,
          outgoingMessageId: string,
        ) {
          undelivered.push([questionId, outgoingMessageId]);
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
      scheduler: {
        isUndelivered: (id: string): boolean => id === 'out:12',
      },
    });

    await handler.handle(createEnvelope(BotsMessageType.POLICE_CHECK_WAITING));

    expect(undelivered).toEqual([[7, 'out:12']]);
    expect(jobs).toMatchObject([
      {
        name: 'fishing-police-question',
        data: { questionId: 7 },
        options: { delay: 0 },
      },
    ]);
  });
});
