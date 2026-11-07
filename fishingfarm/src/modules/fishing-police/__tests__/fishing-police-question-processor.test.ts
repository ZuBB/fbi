import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../../infra/db/client.js';
import { FishingPoliceQuestionsRepository } from '../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import {
  FISHING_POLICE_CONFIRMATION_DELAY_MS,
  FISHING_POLICE_CONFIRMATION_JOB_NAME,
  FISHING_POLICE_QUESTION_JOB_NAME,
  getFishingPoliceRetryDelayMs,
  type OllamaQuestionJobData,
} from '../../../shared/protocol/fishing-police-challenge.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { createFishingPoliceQuestionProcessor } from '../fishing-police-question-processor.js';

const isOurPlayer = (addressee: string | null): boolean =>
  addressee === '@gazdazubb';

const logger = createNoopLogger();

const questionJobData = (
  addressee = '@gazdazubb',
): Extract<
  OllamaQuestionJobData,
  { messageType: BotsMessageType.FISHING_POLICE }
> => ({
  addressee,
  deadlineAt: '2026-07-07T03:08:06.530Z',
  messageId: `message-${addressee}`,
  messageType: BotsMessageType.FISHING_POLICE,
  occuredAt: '2026-07-07T03:05:06.530Z',
  question: 'Скільки буде 9 додати 7?',
});

describe('createFishingPoliceQuestionProcessor', (): void => {
  let db: AppDatabase;
  let repository: FishingPoliceQuestionsRepository;
  let currentTime: Date;

  beforeEach((): void => {
    db = createInMemoryDatabase();
    repository = new FishingPoliceQuestionsRepository(db);
    currentTime = new Date('2026-07-07T03:05:07.000Z');
  });

  afterEach((): void => {
    closeInMemoryDatabase(db);
  });

  const createProcessor = (
    answers: string[],
    deterministicAnswer?: { answer: string; puzzleType: string } | null,
    delayAnswer: () => Promise<void> = (): Promise<void> => Promise.resolve(),
  ): {
    outgoing: string[];
    processor: ReturnType<typeof createFishingPoliceQuestionProcessor>;
    queuedJobs: {
      data: OllamaQuestionJobData;
      name: string;
      options: { delay?: number; jobId: string };
    }[];
    rejectedAnswerCalls: string[][];
  } => {
    const outgoing: string[] = [];
    const queuedJobs: Array<{
      data: OllamaQuestionJobData;
      name: string;
      options: { delay?: number; jobId: string };
    }> = [];
    const rejectedAnswerCalls: string[][] = [];
    const processor = createFishingPoliceQuestionProcessor({
      isOwnPlayer: isOurPlayer,
      answerService: {
        async answer(_question, rejectedAnswers): Promise<string> {
          rejectedAnswerCalls.push(rejectedAnswers ?? []);
          return answers.shift() ?? '!0';
        },
      },
      deterministicAnswerService:
        deterministicAnswer === undefined
          ? undefined
          : {
              async answer(): Promise<{
                answer: string;
                puzzleType: string;
              } | null> {
                return deterministicAnswer;
              },
            },
      delayAnswer,
      async enqueueOutgoingMessage(message): Promise<void> {
        outgoing.push(message);
      },
      logger,
      now: (): Date => currentTime,
      ollamaQuestionQueue: {
        async add(name, data, options): Promise<void> {
          queuedJobs.push({ name, data, options });
        },
      },
      questionsRepository: repository,
    });

    return { outgoing, processor, queuedJobs, rejectedAnswerCalls };
  };

  test('retries immediately after the six-second confirmation window', (): void => {
    expect([1, 2, 3, 4, 5].map(getFishingPoliceRetryDelayMs)).toEqual([
      0, 0, 0, 0, 0,
    ]);
  });

  test('creates row before solving and sends only for our addressee', async (): Promise<void> => {
    const { outgoing, processor, queuedJobs } = createProcessor(['!16']);

    await processor({
      data: questionJobData(),
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    const row = await repository.findQuestionByMessageId('message-@gazdazubb');

    expect(row).toMatchObject({
      addressee: '@gazdazubb',
      asked_at: '2026-07-07T03:05:06.530Z',
      status: 'pending',
    });
    expect(outgoing).toEqual(['16']);
    expect(repository.parseAnswers(row)).toEqual([
      {
        answer: '!16',
        computedAt: '2026-07-07T03:05:07.000Z',
        sentAt: '2026-07-07T03:05:07.000Z',
        status: 'sent',
      },
    ]);
    expect(queuedJobs).toMatchObject([
      {
        name: FISHING_POLICE_CONFIRMATION_JOB_NAME,
        options: {
          delay: FISHING_POLICE_CONFIRMATION_DELAY_MS,
        },
      },
    ]);
  });

  test('waits before delivery and skips an answer closed during the delay', async (): Promise<void> => {
    let delayed = false;
    const { outgoing, processor } = createProcessor(
      ['!16'],
      undefined,
      async () => {
        delayed = true;
        const question =
          await repository.findQuestionByMessageId('message-@gazdazubb');
        await repository.markFailed(question.id, currentTime.toISOString());
      },
    );

    await processor({
      data: questionJobData(),
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    expect(delayed).toBe(true);
    expect(outgoing).toEqual([]);
    expect(
      (await repository.findQuestionByMessageId('message-@gazdazubb')).status,
    ).toBe('failed');
  });

  test('computes but does not send for another player', async (): Promise<void> => {
    const { outgoing, processor, queuedJobs } = createProcessor(['!20']);

    await processor({
      data: questionJobData('@papagelu'),
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    const row = await repository.findQuestionByMessageId('message-@papagelu');

    expect(outgoing).toEqual([]);
    expect(queuedJobs).toEqual([]);
    expect(repository.parseAnswers(row)).toEqual([
      {
        answer: '!20',
        computedAt: '2026-07-07T03:05:07.000Z',
        status: 'computed',
      },
    ]);
  });

  test('stores and sends word answers', async (): Promise<void> => {
    const { outgoing, processor } = createProcessor(['!щука']);

    await processor({
      data: {
        ...questionJobData(),
        question:
          'перевірка кмітливості! Розбери слово «акщу» — які букви переплутані? Відповідь: !<слово>',
      },
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    const row = await repository.findQuestionByMessageId('message-@gazdazubb');

    expect(outgoing).toEqual(['щука']);
    expect(repository.parseAnswers(row)).toMatchObject([
      {
        answer: '!щука',
        status: 'sent',
      },
    ]);
  });

  test('keeps the prefix on option-number answers', async (): Promise<void> => {
    const { outgoing, processor } = createProcessor(['!3']);

    await processor({
      data: {
        ...questionJobData(),
        question:
          'тест! Що НЕ фрукт: 1)Манго 2)Лимон 3)Ключ 4)Слива 5)Персик? Відповідь: !<номер>',
      },
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    expect(outgoing).toEqual(['!3']);
  });

  test('retries after confirmation delay without passed message', async (): Promise<void> => {
    const { outgoing, processor, queuedJobs, rejectedAnswerCalls } =
      createProcessor(['!27', '!24']);

    await processor({
      data: questionJobData(),
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    const row = await repository.findQuestionByMessageId('message-@gazdazubb');
    const sentAt = repository.parseAnswers(row)[0].sentAt!;

    currentTime = new Date('2026-07-07T03:05:12.000Z');
    await processor({
      data: {
        addressee: '@gazdazubb',
        deadlineAt: row.deadline_at,
        messageId: row.message_id,
        questionId: row.id,
        sentAt,
      },
      name: FISHING_POLICE_CONFIRMATION_JOB_NAME,
    });

    const retry = queuedJobs.find((job): boolean => {
      return job.name === FISHING_POLICE_QUESTION_JOB_NAME;
    });

    expect(retry).toBeDefined();
    expect(retry!.options.delay).toBe(0);

    await processor({
      data: retry!.data,
      name: retry!.name,
    });

    const updated = await repository.findQuestionById(row.id);

    expect(outgoing).toEqual(['27', '24']);
    expect(rejectedAnswerCalls).toEqual([[], ['!27']]);
    expect(repository.parseAnswers(updated)).toMatchObject([
      {
        answer: '!27',
        status: 'rejected',
      },
      {
        answer: '!24',
        status: 'sent',
      },
    ]);
  });

  test('uses deterministic answer before Ollama', async (): Promise<void> => {
    const { outgoing, processor, rejectedAnswerCalls } = createProcessor(
      ['!99'],
      {
        answer: '!3',
        puzzleType: 'fish-count',
      },
    );

    await processor({
      data: {
        ...questionJobData(),
        question:
          'порахуй рибок! Скільки 🐟 тут: 🐟🦀🐟🐸🐟 ? Відповідь: !<число> (3 хв)',
      },
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    expect(outgoing).toEqual(['3']);
    expect(rejectedAnswerCalls).toEqual([]);
  });

  test('falls back to Ollama when deterministic answer was already rejected', async (): Promise<void> => {
    const { outgoing, processor, queuedJobs, rejectedAnswerCalls } =
      createProcessor(['!4'], {
        answer: '!3',
        puzzleType: 'fish-count',
      });

    await processor({
      data: {
        ...questionJobData(),
        question:
          'порахуй рибок! Скільки 🐟 тут: 🐟🦀🐟🐸🐟 ? Відповідь: !<число> (3 хв)',
      },
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    const row = await repository.findQuestionByMessageId('message-@gazdazubb');
    const sentAt = repository.parseAnswers(row)[0].sentAt!;

    currentTime = new Date('2026-07-07T03:05:12.000Z');
    await processor({
      data: {
        addressee: '@gazdazubb',
        deadlineAt: row.deadline_at,
        messageId: row.message_id,
        questionId: row.id,
        sentAt,
      },
      name: FISHING_POLICE_CONFIRMATION_JOB_NAME,
    });

    const retry = queuedJobs.find((job): boolean => {
      return job.name === FISHING_POLICE_QUESTION_JOB_NAME;
    });
    expect(retry!.options.delay).toBe(0);

    await processor({
      data: retry!.data,
      name: retry!.name,
    });

    expect(outgoing).toEqual(['3', '4']);
    expect(rejectedAnswerCalls).toEqual([['!3']]);
  });

  test('does not send an answer that was already rejected', async (): Promise<void> => {
    const { outgoing, processor, queuedJobs } = createProcessor(['!4', '!4']);

    await processor({
      data: questionJobData(),
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    const row = await repository.findQuestionByMessageId('message-@gazdazubb');
    const sentAt = repository.parseAnswers(row)[0].sentAt!;

    currentTime = new Date('2026-07-07T03:05:13.000Z');
    await processor({
      data: {
        addressee: '@gazdazubb',
        deadlineAt: row.deadline_at,
        messageId: row.message_id,
        questionId: row.id,
        sentAt,
      },
      name: FISHING_POLICE_CONFIRMATION_JOB_NAME,
    });

    const retry = queuedJobs.find(
      (job): boolean => job.name === FISHING_POLICE_QUESTION_JOB_NAME,
    );

    await expect(
      processor({
        data: retry!.data,
        name: retry!.name,
      }),
    ).rejects.toThrow('Fishing police answer was already rejected: !4');
    expect(outgoing).toEqual(['4']);
  });

  test('does not retry answered questions', async (): Promise<void> => {
    const { processor, queuedJobs } = createProcessor(['!16']);

    await processor({
      data: questionJobData(),
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    const row = await repository.findQuestionByMessageId('message-@gazdazubb');
    const sentAt = repository.parseAnswers(row)[0].sentAt!;

    await repository.markLatestPendingQuestionAnsweredForAddressee(
      '@gazdazubb',
      '2026-07-07T03:05:08.000Z',
    );

    await processor({
      data: {
        addressee: '@gazdazubb',
        deadlineAt: row.deadline_at,
        messageId: row.message_id,
        questionId: row.id,
        sentAt,
      },
      name: FISHING_POLICE_CONFIRMATION_JOB_NAME,
    });

    expect(
      queuedJobs.filter((job): boolean => {
        return job.name === FISHING_POLICE_QUESTION_JOB_NAME;
      }),
    ).toEqual([]);
  });

  test('marks expired question failed without solving', async (): Promise<void> => {
    const { outgoing, processor, rejectedAnswerCalls } = createProcessor([
      '!16',
    ]);
    currentTime = new Date('2026-07-07T03:08:07.000Z');

    await processor({
      data: questionJobData(),
      name: FISHING_POLICE_QUESTION_JOB_NAME,
    });

    const row = await repository.findQuestionByMessageId('message-@gazdazubb');

    expect(row?.status).toBe('failed');
    expect(outgoing).toEqual([]);
    expect(rejectedAnswerCalls).toEqual([]);
  });
});
