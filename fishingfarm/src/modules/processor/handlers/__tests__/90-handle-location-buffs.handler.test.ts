import { describe, expect, test } from 'bun:test';

import type {
  BuffsRepository,
  StatesRepository,
} from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { createHandleLocationBuffsPersistenceCase } from '../90-persistence/handle-location-buffs.case.js';

describe('90 persistence: location buff cases', () => {
  test('preserves location buffs when the configured player is pushed to shore', async () => {
    const endedAt: string[] = [];
    const handler = createHandleLocationBuffsPersistenceCase({
      buffsRepository: {
        endLocation: (at: string) => endedAt.push(at),
      } as unknown as BuffsRepository,
      statesRepository: {} as StatesRepository,
    });

    await handler.handle({
      occuredAt: '2026-07-12T10:30:00.000Z',
      transformedEvent: {
        addressee: '@gazdazubb',
        messageType: BotsMessageType.PUSHED_TO_SHORE,
      },
    } as unknown as MessageEventEnvelope);

    expect(endedAt).toEqual([]);
  });

  test('ends location buffs when the configured player returns from fishing', async () => {
    const endedAt: string[] = [];
    const handler = createHandleLocationBuffsPersistenceCase({
      buffsRepository: {
        endLocation: (at: string) => endedAt.push(at),
      } as unknown as BuffsRepository,
      statesRepository: {} as StatesRepository,
    });

    await handler.handle({
      occuredAt: '2026-07-12T10:30:00.000Z',
      transformedEvent: {
        addressee: '@gazdazubb',
        messageType: BotsMessageType.RETURN_FROM_FISHING,
      },
    } as unknown as MessageEventEnvelope);

    expect(endedAt).toEqual(['2026-07-12T10:30:00.000Z']);
  });

  test('ends location buffs when the configured player sells their catch', async () => {
    const endedAt: string[] = [];
    const handler = createHandleLocationBuffsPersistenceCase({
      buffsRepository: {
        endLocation: (at: string) => endedAt.push(at),
      } as unknown as BuffsRepository,
      statesRepository: {} as StatesRepository,
    });

    await handler.handle({
      occuredAt: '2026-07-12T10:30:00.000Z',
      transformedEvent: {
        addressee: '@gazdazubb',
        messageType: BotsMessageType.END_FISHING,
      },
    } as unknown as MessageEventEnvelope);

    expect(endedAt).toEqual(['2026-07-12T10:30:00.000Z']);
  });

  test('persists a temporary scouting candidate for the decider', async () => {
    const saved: unknown[] = [];
    const scouted: unknown[][] = [];
    const persistenceCase = createHandleLocationBuffsPersistenceCase({
      buffsRepository: {
        recordScoutCandidate: (...args: unknown[]) => scouted.push(args),
      } as unknown as BuffsRepository,
      statesRepository: {
        upsertPlayerState: (state: unknown) => {
          saved.push(state);
          return Promise.resolve();
        },
      } as unknown as StatesRepository,
    });
    const event = {
      occuredAt: '2026-07-12T10:00:00.000Z',
      transformedEvent: {
        addressee: '@gazdazubb',
        messageType: BotsMessageType.INTELLIGENCE_RESULT,
        meaning: {
          objectType: BotsMessageType.INTELLIGENCE_RESULT,
          state: {
            spotName: 'Крижане джерело',
            spotEmoji: '❄️',
            buffs: [{ type: 'cooldown', value: 15 }],
            seed: null,
          },
        },
      },
    } as unknown as MessageEventEnvelope;

    await persistenceCase.handle(event);

    expect(saved).toHaveLength(1);
    expect(scouted).toEqual([
      [
        'Крижане джерело',
        [{ type: 'cooldown', value: 15 }],
        '2026-07-12T10:00:00.000Z',
      ],
    ]);
    expect(saved[0]).toMatchObject({
      changedAt: '2026-07-12T10:00:00.000Z',
      objectType: 'location-scout-candidate',
      player: '@gazdazubb',
      validTill: '2026-07-12T10:03:00.000Z',
    });
  });
});
