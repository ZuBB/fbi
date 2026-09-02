import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../../../infra/db/client.js';
import type { FishingPoliceQuestionsRepository } from '../../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { runtimeConfig } from '../../../../shared/config/runtime.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  commands,
  FishingCommands,
} from '../../../../shared/protocol/commands/fishing.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { createCloseFishingPoliceQuestionHandler } from '../80-fishing-police/close-question.case.js';
import { createEnqueueOllamaQuestionHandler } from '../80-fishing-police/enqueue-question.case.js';
import { createEnqueueFullBoatDumpCommandsHandler } from '../91-enqueueing/enqueue-full-boat-dump-commands.case.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  currentBoatLoad = 110,
  boatCapacity = 110,
  addressee = '@gazdazubb',
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-07T01:04:47.016Z',
  originalEvent: {
    channel: channelName,
    tags: {},
    message: '',
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee,
    messageTypeString: '🎣',
    messageType: BotsMessageType.CAUGHT_FISH_RARE,
    message:
      `зловив 🐟 Карась! +294 хутро (+17xp) 📈x1.5 ` +
      `🚣${currentBoatLoad}/${boatCapacity} ⏳17:01`,
    meaning: {
      objectType: BotsMessageType.CAUGHT_FISH,
      state: { currentBoatLoad, boatCapacity },
    },
  },
});

describe('createEnqueueFullBoatDumpCommandsHandler', () => {
  test('prepends an idempotent return command for the full catch', async () => {
    const messages: unknown[] = [];
    const handler = createEnqueueFullBoatDumpCommandsHandler({
      scheduler: {
        urgent: {
          prependMessageToHead(message: unknown) {
            messages.push(message);
          },
        },
      } as unknown as MessageScheduler,
    });

    await handler.handle(createEnvelope());

    expect(messages).toEqual([
      {
        message: commands[FishingCommands.RETURN].text,
        originOccurrenceId: 'full-boat-return:message-1',
      },
    ]);
  });

  test('ignores partial boat loads and other players', async () => {
    const messages: unknown[] = [];
    const handler = createEnqueueFullBoatDumpCommandsHandler({
      scheduler: {
        urgent: {
          prependMessageToHead(message: unknown) {
            messages.push(message);
          },
        },
      } as unknown as MessageScheduler,
    });

    await handler.handle(createEnvelope(109, 110));
    await handler.handle(createEnvelope(110, 110, '@someoneelse'));

    expect(messages).toEqual([]);
  });
});

describe('full boat scheduler integration', () => {
  const logger = createNoopLogger();
  let db: AppDatabase;
  let nowMs: number;
  let scheduler: MessageScheduler;

  beforeEach(() => {
    db = createInMemoryDatabase();
    nowMs = new Date('2026-08-31T13:28:00.000Z').getTime();
    scheduler = new MessageScheduler(db, logger, () => nowMs);
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('preempts older urgent work and stays idempotent', async () => {
    scheduler.urgent.appendMessage('розвідка');
    scheduler.urgent.appendMessage(commands[FishingCommands.FISHING].text);
    const handler = createEnqueueFullBoatDumpCommandsHandler({ scheduler });

    await handler.handle(createEnvelope());
    await handler.handle(createEnvelope());

    expect(scheduler.urgent.list()).toHaveLength(3);
    expect(await scheduler.claimNext()).toMatchObject({
      message: commands[FishingCommands.RETURN].text,
      originOccurrenceId: 'full-boat-return:message-1',
    });
  });

  test('preserves the original return across a police pause and resume', async () => {
    const twitchScheduler = new MessageScheduler(db, logger, () => nowMs);
    scheduler.urgent.appendMessage('розвідка');
    scheduler.urgent.appendMessage(commands[FishingCommands.FISHING].text);
    const fullBoatHandler = createEnqueueFullBoatDumpCommandsHandler({
      scheduler,
    });
    await fullBoatHandler.handle(createEnvelope());
    const originalReturn = scheduler.urgent.list()[0];

    const policeQuestion = createEnvelope();
    policeQuestion.messageId = 'police-question-1';
    policeQuestion.occuredAt = new Date(nowMs).toISOString();
    policeQuestion.transformedEvent.addressee = `@${runtimeConfig.chatter.senderUsername}`;
    policeQuestion.transformedEvent.messageType =
      BotsMessageType.FISHING_POLICE;
    policeQuestion.transformedEvent.message =
      'адмірал Осетров перевіряє мозок: 8 плюс 3? Відповідь: !<число> (3 хв)';
    const enqueuePoliceQuestion = createEnqueueOllamaQuestionHandler({
      scheduler,
      ollamaQuestionQueue: { async add() {} },
    });
    await enqueuePoliceQuestion.handle(policeQuestion);

    expect(await twitchScheduler.claimNext()).toBeNull();
    expect(twitchScheduler.urgent.list()[0]?.id).toBe(originalReturn.id);

    const answerId = scheduler.emergency.appendMessage('!11');
    const answer = await twitchScheduler.claimNext();
    expect(answer?.id).toBe(answerId);
    twitchScheduler.markSent(answer!);
    nowMs += 2_000;

    const policePassed = createEnvelope();
    policePassed.messageId = 'police-passed-1';
    policePassed.occuredAt = new Date(nowMs).toISOString();
    policePassed.transformedEvent.addressee = `@${runtimeConfig.chatter.senderUsername}`;
    policePassed.transformedEvent.messageType =
      BotsMessageType.POLICE_CHECK_PASSED;
    const closePoliceQuestion = createCloseFishingPoliceQuestionHandler({
      scheduler,
      fishingPoliceQuestionsRepository: {
        async markLatestPendingQuestionAnsweredForAddressee() {
          return null;
        },
      } as unknown as FishingPoliceQuestionsRepository,
    });
    await closePoliceQuestion.handle(policePassed);

    expect(await twitchScheduler.claimNext()).toMatchObject({
      id: `out:${originalReturn.id}`,
      message: commands[FishingCommands.RETURN].text,
      originOccurrenceId: 'full-boat-return:message-1',
    });
  });
});
