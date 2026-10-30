import { expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { FishingPoliceAnswerService } from '../../../fishing-police/fishing-police-answer-service.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import { createEnqueueOllamaQuestionHandler } from '../80-fishing-police/enqueue-question.case.js';

const ourPlayer = (addressee: string | null): string | null =>
  addressee === '@gazdazubb' ? addressee : null;

const createEnvelope = (message: string): MessageEventEnvelope => ({
  messageId: crypto.randomUUID(),
  occuredAt: '2026-07-07T01:04:47.016Z',
  originalEvent: {
    channel: `#${FISHING_BOT_NAME}`,
    tags: {},
    message,
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee: '@gazdazubb',
    messageTypeString: null,
    messageType: BotsMessageType.FISHING_POLICE,
    message,
    meaning: null,
  },
});

test('80 fishing police answers queued questions with real local Ollama', async () => {
  const jobs: Array<{ question: string }> = [];
  const handler = createEnqueueOllamaQuestionHandler({
    findOwnPlayer: ourPlayer,
    scheduler: {
      pause() {},
      async resume() {},
    } as unknown as MessageScheduler,
    ollamaQuestionQueue: {
      async add(_name, data) {
        jobs.push(data);
      },
    },
  });
  const answerService = new FishingPoliceAnswerService();
  const cases = [
    [
      '🚔🐟 @gazdazubb, яка буква пропущена: «Щ_КА»? 1)е 2)і 3)о 4)а 5)у Відповідь: !<номер> (3 хв)',
      '!5',
    ],
    [
      '🚔🐟 @gazdazubb, капітан Судаков питає: 3 разів по 6 — скільки? Відповідь: !<число>',
      '!18',
    ],
    [
      '🚔🐟 @gazdazubb, яка буква пропущена: «Щ_КА»? 1)е 2)і 3)о 4)у 5)а Відповідь: !<номер> (3 хв)',
      '!4',
    ],
  ] as const;

  for (const [question] of cases)
    await handler.handle(createEnvelope(question));
  for (const [index, [, expected]] of cases.entries()) {
    await expect(answerService.answer(jobs[index].question)).resolves.toBe(
      expected,
    );
  }
}, 180_000);
