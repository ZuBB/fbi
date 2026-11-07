import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../client.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../test-utils.js';
import { FishingPoliceQuestionsRepository } from '../fishing-police-questions-repository.js';

describe('FishingPoliceQuestionsRepository', () => {
  let db: AppDatabase;
  let repository: FishingPoliceQuestionsRepository;

  beforeEach(() => {
    db = createInMemoryDatabase();
    repository = new FishingPoliceQuestionsRepository(db);
  });

  afterEach(() => {
    closeInMemoryDatabase(db);
  });

  test('creates question idempotently from message data', async () => {
    const first = await repository.createQuestion({
      addressee: '@gazdazubb',
      asked_at: '2026-07-07T03:05:06.530Z',
      deadline_at: '2026-07-07T03:08:06.530Z',
      message_id: 'message-1',
      question: 'Скільки буде 9 додати 7?',
    });
    const second = await repository.createQuestion({
      addressee: '@gazdazubb',
      asked_at: '2026-07-07T03:05:07.000Z',
      deadline_at: '2026-07-07T03:08:07.000Z',
      message_id: 'message-1',
      question: 'changed',
    });

    expect(second.id).toBe(first.id);
    expect(second.question).toBe('Скільки буде 9 додати 7?');
    expect(second.asked_at).toBe('2026-07-07T03:05:06.530Z');
    expect(second.status).toBe('pending');
  });

  test('appends and rejects answer attempts', async () => {
    const question = await repository.createQuestion({
      addressee: '@gazdazubb',
      asked_at: '2026-07-07T03:05:06.530Z',
      deadline_at: '2026-07-07T03:08:06.530Z',
      message_id: 'message-1',
      question: 'Скільки буде 9 додати 7?',
    });

    await repository.appendAnswerAttempt(question.id, {
      answer: '!16',
      computedAt: '2026-07-07T03:05:07.000Z',
      sentAt: '2026-07-07T03:05:07.100Z',
      status: 'sent',
    });

    expect(
      await repository.markSentAttemptRejected(
        question.id,
        '2026-07-07T03:05:07.100Z',
      ),
    ).toBe(true);

    const updated = await repository.findQuestionById(question.id);

    expect(repository.parseAnswers(updated)).toEqual([
      {
        answer: '!16',
        computedAt: '2026-07-07T03:05:07.000Z',
        sentAt: '2026-07-07T03:05:07.100Z',
        status: 'rejected',
      },
    ]);
  });

  test('rejects latest sent attempt without sentAt', async () => {
    const question = await repository.createQuestion({
      addressee: '@gazdazubb',
      asked_at: '2026-07-07T03:05:06.530Z',
      deadline_at: '2026-07-07T03:08:06.530Z',
      message_id: 'message-1',
      question: 'Скільки буде 9 додати 7?',
    });

    await repository.appendAnswerAttempt(question.id, {
      answer: '!16',
      computedAt: '2026-07-07T03:05:07.000Z',
      sentAt: '2026-07-07T03:05:07.100Z',
      status: 'sent',
    });
    await repository.appendAnswerAttempt(question.id, {
      answer: '!17',
      computedAt: '2026-07-07T03:05:12.000Z',
      sentAt: '2026-07-07T03:05:12.100Z',
      status: 'sent',
    });

    expect(await repository.markLatestSentAttemptRejected(question.id)).toBe(
      true,
    );

    const updated = await repository.findQuestionById(question.id);

    expect(repository.parseAnswers(updated)).toMatchObject([
      {
        answer: '!16',
        status: 'sent',
      },
      {
        answer: '!17',
        status: 'rejected',
      },
    ]);
  });

  test('marks a queued attempt undelivered once', async () => {
    const question = await repository.createQuestion({
      addressee: '@gazdazubb',
      asked_at: '2026-11-06T23:01:05.815Z',
      deadline_at: '2026-11-06T23:04:05.815Z',
      message_id: 'message-1',
      question: 'Розбери слово «гуовр». Відповідь: !<слово>',
    });
    await repository.appendAnswerAttempt(question.id, {
      answer: '!вугор',
      computedAt: '2026-11-06T23:01:08.834Z',
      outgoingMessageId: 'out:115326',
      status: 'queued',
    });

    expect(
      await repository.markQueuedAttemptUndelivered(question.id, 'out:115326'),
    ).toBe(true);
    expect(
      await repository.markQueuedAttemptUndelivered(question.id, 'out:115326'),
    ).toBe(false);
    expect(
      repository.parseAnswers(await repository.findQuestionById(question.id)),
    ).toMatchObject([{ answer: '!вугор', status: 'undelivered' }]);
  });

  test('marks latest pending question for addressee as answered', async () => {
    await repository.createQuestion({
      addressee: '@gazdazubb',
      asked_at: '2026-07-07T03:00:00.000Z',
      deadline_at: '2026-07-07T03:03:00.000Z',
      message_id: 'message-1',
      question: 'first',
    });
    const latest = await repository.createQuestion({
      addressee: '@gazdazubb',
      asked_at: '2026-07-07T03:05:00.000Z',
      deadline_at: '2026-07-07T03:08:00.000Z',
      message_id: 'message-2',
      question: 'second',
    });

    const answered =
      await repository.markLatestPendingQuestionAnsweredForAddressee(
        '@gazdazubb',
        '2026-07-07T03:05:10.000Z',
      );

    expect(answered?.id).toBe(latest.id);
    expect(answered?.status).toBe('answered');
    expect(answered?.closed_at).toBe('2026-07-07T03:05:10.000Z');
  });

  test('marks expired pending questions failed', async () => {
    const expired = await repository.createQuestion({
      addressee: '@gazdazubb',
      asked_at: '2026-07-07T03:00:00.000Z',
      deadline_at: '2026-07-07T03:03:00.000Z',
      message_id: 'message-1',
      question: 'expired',
    });
    const active = await repository.createQuestion({
      addressee: '@gazdazubb',
      asked_at: '2026-07-07T03:04:00.000Z',
      deadline_at: '2026-07-07T03:07:00.000Z',
      message_id: 'message-2',
      question: 'active',
    });

    expect(
      await repository.markExpiredPendingQuestionsFailed(
        '2026-07-07T03:05:00.000Z',
      ),
    ).toBe(1);

    expect((await repository.findQuestionById(expired.id))?.status).toBe(
      'failed',
    );
    expect((await repository.findQuestionById(active.id))?.status).toBe(
      'pending',
    );
  });
});
