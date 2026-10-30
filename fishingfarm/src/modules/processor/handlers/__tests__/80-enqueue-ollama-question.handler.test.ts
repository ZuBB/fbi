import { describe, expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import {
  createEnqueueOllamaQuestionHandler,
  normalizeFishingPoliceQuestion,
} from '../80-fishing-police/enqueue-question.case.js';

const ourPlayer = (addressee: string | null): string | null =>
  addressee === '@gazdazubb' ? addressee : null;

const channelName = `#${FISHING_BOT_NAME}`;
const scheduler = {
  async pauseUntil() {},
  async resume() {},
} as unknown as MessageScheduler;

const createEnvelope = (
  messageType: BotsMessageType | null,
  message = 'яка буква пропущена: «Щ_КА»? 1)е 2)і 3)о 4)у 5)а Відповідь: !<номер> (3 хв)',
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-07T01:04:47.016Z',
  originalEvent: {
    channel: channelName,
    tags: {},
    message,
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee: '@gazdazubb',
    messageTypeString: null,
    messageType,
    message,
    meaning: null,
  },
});

describe('80 fishing police: enqueue Ollama question', () => {
  test('queues fishing police questions after persistence', async () => {
    const jobs: unknown[] = [];
    const handler = createEnqueueOllamaQuestionHandler({
      findOwnPlayer: ourPlayer,
      scheduler,
      ollamaQuestionQueue: {
        async add(name, data, options) {
          jobs.push({ name, data, options });
        },
      },
    });

    await handler.handle(createEnvelope(BotsMessageType.FISHING_POLICE));

    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      name: 'fishing-police-question',
      data: {
        addressee: '@gazdazubb',
        deadlineAt: '2026-07-07T01:07:47.016Z',
        messageId: 'message-1',
        messageType: BotsMessageType.FISHING_POLICE,
        occuredAt: '2026-07-07T01:04:47.016Z',
        question:
          'яка буква пропущена: «Щ_КА»? 1)е 2)і 3)о 4)у 5)а Відповідь: !<номер>',
      },
      options: {
        jobId: 'ollama-question-message-1',
      },
    });
    expect(
      (jobs[0] as { options: { jobId: string } }).options.jobId,
    ).not.toContain(':');
  });

  test('uses the police question minute suffix as the deadline window', async () => {
    const jobs: unknown[] = [];
    const handler = createEnqueueOllamaQuestionHandler({
      findOwnPlayer: ourPlayer,
      scheduler,
      ollamaQuestionQueue: {
        async add(name, data, options) {
          jobs.push({ name, data, options });
        },
      },
    });

    await handler.handle(
      createEnvelope(
        BotsMessageType.FISHING_POLICE,
        'адмірал Осетров перевіряє мозок: (4 плюс 5) помножити на 3? Відповідь: !<число> (2 хв)',
      ),
    );

    expect(jobs[0]).toMatchObject({
      data: {
        deadlineAt: '2026-07-07T01:06:47.016Z',
        question:
          'адмірал Осетров перевіряє мозок: (4 плюс 5) помножити на 3? Відповідь: !<число>',
      },
    });
  });

  test('normalizes question text and falls back to the default deadline', () => {
    expect(
      normalizeFishingPoliceQuestion(
        'капітан Судаков питає: 3 разів по 6 — скільки? Відповідь: !<число>',
      ),
    ).toEqual({
      deadlineMs: 180_000,
      question:
        'капітан Судаков питає: 3 разів по 6 — скільки? Відповідь: !<число>',
    });
  });

  test('ignores non-police messages', async () => {
    const jobs: unknown[] = [];
    const handler = createEnqueueOllamaQuestionHandler({
      findOwnPlayer: ourPlayer,
      scheduler,
      ollamaQuestionQueue: {
        async add(name, data, options) {
          jobs.push({ name, data, options });
        },
      },
    });

    await handler.handle(createEnvelope(BotsMessageType.WEATHER));

    expect(jobs).toEqual([]);
  });

  test('pauses only questions addressed to our player', async () => {
    const calls: string[] = [];
    const handler = createEnqueueOllamaQuestionHandler({
      findOwnPlayer: ourPlayer,
      scheduler: {
        async pauseUntil(reason: string, until: Date) {
          calls.push(`pause:${reason}:${until.toISOString()}`);
        },
        async resume(reason: string) {
          calls.push(`resume:${reason}`);
        },
      } as unknown as MessageScheduler,
      ollamaQuestionQueue: { async add() {} },
    });
    const own = createEnvelope(BotsMessageType.FISHING_POLICE);
    own.transformedEvent.addressee = '@gazdazubb';
    const other = createEnvelope(BotsMessageType.FISHING_POLICE);
    other.messageId = 'message-2';
    other.transformedEvent.addressee = '@another-player';

    await handler.handle(own);
    await handler.handle(other);

    expect(calls).toEqual(['pause:fishing-police:2026-07-07T01:07:47.016Z']);
  });

  test('resumes when queueing an own question fails', async () => {
    const calls: string[] = [];
    const failure = new Error('queue unavailable');
    const handler = createEnqueueOllamaQuestionHandler({
      findOwnPlayer: ourPlayer,
      scheduler: {
        async pauseUntil(reason: string, until: Date) {
          calls.push(`pause:${reason}:${until.toISOString()}`);
        },
        async resume(reason: string) {
          calls.push(`resume:${reason}`);
        },
      } as unknown as MessageScheduler,
      ollamaQuestionQueue: {
        async add() {
          throw failure;
        },
      },
    });
    const event = createEnvelope(BotsMessageType.FISHING_POLICE);
    event.transformedEvent.addressee = '@gazdazubb';

    expect(handler.handle(event)).rejects.toBe(failure);
    await Promise.resolve();
    expect(calls).toEqual([
      'pause:fishing-police:2026-07-07T01:07:47.016Z',
      'resume:fishing-police',
    ]);
  });
});
