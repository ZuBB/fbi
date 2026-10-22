import { describe, expect, test } from 'bun:test';

import type { FishingPoliceQuestionsRepository } from '../../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import { createCloseFishingPoliceQuestionHandler } from '../80-fishing-police/close-question.case.js';

const ourPlayer = (addressee: string | null): string | null =>
  addressee === '@gazdazubb' ? addressee : null;

const channelName = `#${FISHING_BOT_NAME}`;
const scheduler = { async resume() {} } as unknown as MessageScheduler;

const createEnvelope = (
  messageType: BotsMessageType | null,
  addressee = '@gazdazubb',
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-07T03:06:34.796Z',
  originalEvent: {
    channel: channelName,
    tags: {},
    message: '',
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee,
    messageTypeString: null,
    messageType,
    message: '',
    meaning: null,
  },
});

describe('80 fishing police: close question', () => {
  test('closes latest pending question on passed police check', async () => {
    const calls: unknown[] = [];
    const handler = createCloseFishingPoliceQuestionHandler({
      findOwnPlayer: ourPlayer,
      scheduler,
      fishingPoliceQuestionsRepository: {
        async markLatestPendingQuestionAnsweredForAddressee(
          addressee: string,
          closedAt: string,
        ) {
          calls.push({ addressee, closedAt });
          return {
            id: 1,
            message_id: 'question-message-1',
          };
        },
      } as unknown as FishingPoliceQuestionsRepository,
    });

    await handler.handle(createEnvelope(BotsMessageType.POLICE_CHECK_PASSED));

    expect(calls).toEqual([
      {
        addressee: '@gazdazubb',
        closedAt: '2026-07-07T03:06:34.796Z',
      },
    ]);
  });

  test('ignores other message types and missing addressee', async () => {
    const calls: unknown[] = [];
    const handler = createCloseFishingPoliceQuestionHandler({
      findOwnPlayer: ourPlayer,
      scheduler,
      fishingPoliceQuestionsRepository: {
        async markLatestPendingQuestionAnsweredForAddressee() {
          calls.push({});
          return null;
        },
      } as unknown as FishingPoliceQuestionsRepository,
    });

    await handler.handle(createEnvelope(BotsMessageType.FISHING_POLICE));
    await handler.handle(
      createEnvelope(BotsMessageType.POLICE_CHECK_PASSED, ''),
    );

    expect(calls).toEqual([]);
  });

  test('marks a missed own question failed and resumes normal scheduling', async () => {
    const calls: unknown[] = [];
    const handler = createCloseFishingPoliceQuestionHandler({
      findOwnPlayer: ourPlayer,
      scheduler: {
        async resume(reason: string) {
          calls.push({ resume: reason });
        },
      } as unknown as MessageScheduler,
      fishingPoliceQuestionsRepository: {
        async markLatestPendingQuestionFailedForAddressee(
          addressee: string,
          closedAt: string,
        ) {
          calls.push({ addressee, closedAt });
          return null;
        },
      } as unknown as FishingPoliceQuestionsRepository,
    });

    await handler.handle(
      createEnvelope(BotsMessageType.POLICE_CHECK_MISSED, '@gazdazubb'),
    );

    expect(calls).toEqual([
      {
        addressee: '@gazdazubb',
        closedAt: '2026-07-07T03:06:34.796Z',
      },
      { resume: 'fishing-police' },
    ]);
  });
});
