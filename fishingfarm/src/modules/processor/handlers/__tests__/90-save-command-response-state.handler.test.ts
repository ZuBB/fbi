import { describe, expect, test } from 'bun:test';

import type { StatesRepository } from '../../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { getCommandResponseStateObjectType } from '../../../../shared/protocol/command-response-state.js';
import { FishingCommands } from '../../../../shared/protocol/commands/fishing.js';
import { SocialCommands } from '../../../../shared/protocol/commands/social.js';
import { createSaveCommandResponseStateHandler } from '../90-persistence/save-command-response-state.case.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  messageType: BotsMessageType,
  addressee = '@gazdazubb',
  nextAllowedAt?: string,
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
    messageTypeString: null,
    messageType,
    message: '',
    meaning: nextAllowedAt
      ? {
          objectType: BotsMessageType.INTELLIGENCE_NOT_READY,
          state: { nextAllowedAt },
        }
      : null,
  },
});

describe('90 persistence: command response state', () => {
  test('stores fishing response time', async () => {
    const rows: unknown[] = [];
    const handler = createSaveCommandResponseStateHandler({
      statesRepository: {
        async upsertPlayerState(row: unknown) {
          rows.push(row);
        },
      } as unknown as StatesRepository,
    });

    await handler.handle(createEnvelope(BotsMessageType.CAUGHT_FISH_REGULAR));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      changedAt: '2026-07-07T01:04:47.016Z',
      objectType: getCommandResponseStateObjectType(FishingCommands.FISHING),
      player: '@gazdazubb',
    });
    expect(JSON.parse((rows[0] as { state: string }).state)).toEqual({
      commandId: FishingCommands.FISHING,
      lastResponseAt: '2026-07-07T01:04:47.016Z',
    });
  });

  test('stores trash catch as a fishing response', async () => {
    const rows: unknown[] = [];
    const handler = createSaveCommandResponseStateHandler({
      statesRepository: {
        async upsertPlayerState(row: unknown) {
          rows.push(row);
        },
      } as unknown as StatesRepository,
    });

    await handler.handle(createEnvelope(BotsMessageType.CAUGHT_TRASH));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      objectType: getCommandResponseStateObjectType(FishingCommands.FISHING),
      player: '@gazdazubb',
    });
  });

  test('stores scout response time', async () => {
    const rows: unknown[] = [];
    const handler = createSaveCommandResponseStateHandler({
      statesRepository: {
        async upsertPlayerState(row: unknown) {
          rows.push(row);
        },
      } as unknown as StatesRepository,
    });

    await handler.handle(createEnvelope(BotsMessageType.INTELLIGENCE_RESULT));

    expect(rows[0]).toMatchObject({
      objectType: getCommandResponseStateObjectType(SocialCommands.SCOUT),
      player: '@gazdazubb',
    });
    expect(JSON.parse((rows[0] as { state: string }).state)).toEqual({
      commandId: SocialCommands.SCOUT,
      lastResponseAt: '2026-07-07T01:04:47.016Z',
    });
  });

  test('stores the authoritative retry time from an early scout response', async () => {
    const rows: unknown[] = [];
    const nextAllowedAt = '2026-07-07T01:05:06.016Z';
    const handler = createSaveCommandResponseStateHandler({
      statesRepository: {
        async upsertPlayerState(row: unknown) {
          rows.push(row);
        },
      } as unknown as StatesRepository,
    });

    await handler.handle(
      createEnvelope(
        BotsMessageType.INTELLIGENCE_NOT_READY,
        '@gazdazubb',
        nextAllowedAt,
      ),
    );

    expect(JSON.parse((rows[0] as { state: string }).state)).toEqual({
      commandId: SocialCommands.SCOUT,
      lastResponseAt: '2026-07-07T01:04:47.016Z',
      nextAllowedAt,
    });
  });

  test('ignores responses without addressee', async () => {
    const rows: unknown[] = [];
    const handler = createSaveCommandResponseStateHandler({
      statesRepository: {
        async upsertPlayerState(row: unknown) {
          rows.push(row);
        },
      } as unknown as StatesRepository,
    });

    await handler.handle(
      createEnvelope(BotsMessageType.CAUGHT_FISH_REGULAR, ''),
    );

    expect(rows).toEqual([]);
  });
});
