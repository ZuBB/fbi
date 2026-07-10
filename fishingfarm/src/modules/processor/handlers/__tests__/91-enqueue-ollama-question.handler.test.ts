import { describe, expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { FishingPoliceAnswerService } from '../../../decider/fishing-police-answer-service.js';
import {
  createEnqueueOllamaQuestionHandler,
  normalizeFishingPoliceQuestion,
} from '../91-enqueue-ollama-question.handler.js';

const channelName = `#${FISHING_BOT_NAME}`;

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

describe('createEnqueueOllamaQuestionHandler', () => {
  test('queues fishing police questions after persistence', async () => {
    const jobs: unknown[] = [];
    const handler = createEnqueueOllamaQuestionHandler({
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
    expect((jobs[0] as { options: { jobId: string } }).options.jobId).not.toContain(':');
  });

  test('uses the police question minute suffix as the deadline window', async () => {
    const jobs: unknown[] = [];
    const handler = createEnqueueOllamaQuestionHandler({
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
      question: 'капітан Судаков питає: 3 разів по 6 — скільки? Відповідь: !<число>',
    });
  });

  test('ignores non-police messages', async () => {
    const jobs: unknown[] = [];
    const handler = createEnqueueOllamaQuestionHandler({
      ollamaQuestionQueue: {
        async add(name, data, options) {
          jobs.push({ name, data, options });
        },
      },
    });

    await handler.handle(createEnvelope(BotsMessageType.WEATHER));

    expect(jobs).toEqual([]);
  });

  if (process.env.RUN_OLLAMA_INTEGRATION_TESTS === '1') {
    test(
      'answers queued fishing police questions with real local Ollama',
      async () => {
        const jobs: Array<{ data: { question: string } }> = [];
        const handler = createEnqueueOllamaQuestionHandler({
          ollamaQuestionQueue: {
            async add(_name, data) {
              jobs.push({ data });
            },
          },
        });
        const answerService = new FishingPoliceAnswerService();

        await handler.handle(
          createEnvelope(
            BotsMessageType.FISHING_POLICE,
            '🚔🐟 @gazdazubb, яка буква пропущена: «Щ_КА»? 1)е 2)і 3)о 4)а 5)у Відповідь: !<номер> (3 хв)',
          ),
        );
        await handler.handle(
          createEnvelope(
            BotsMessageType.FISHING_POLICE,
            '🚔🐟 @gazdazubb, капітан Судаков питає: 3 разів по 6 — скільки? Відповідь: !<число>',
          ),
        );
        await handler.handle(
          createEnvelope(
            BotsMessageType.FISHING_POLICE,
            '🚔🐟 @gazdazubb, яка буква пропущена: «Щ_КА»? 1)е 2)і 3)о 4)у 5)а Відповідь: !<номер> (3 хв)',
          ),
        );

        await expect(answerService.answer(jobs[0]!.data.question)).resolves.toBe('!5');
        await expect(answerService.answer(jobs[1]!.data.question)).resolves.toBe('!18');
        await expect(answerService.answer(jobs[2]!.data.question)).resolves.toBe('!4');
      },
      180_000,
    );
  } else {
    test.skip('answers queued fishing police questions with real local Ollama', () => {});
  }
});
