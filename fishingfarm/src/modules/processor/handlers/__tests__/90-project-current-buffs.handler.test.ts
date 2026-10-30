import { describe, expect, test } from 'bun:test';

import type { BuffsRepository } from '../../../../infra/db/index.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { createProjectCurrentBuffsHandler } from '../90-persistence/project-current-buffs.case.js';

const ourPlayer = (addressee: string | null): string | null =>
  addressee === '@teammate_one' ? addressee : null;

const cooked = (addressee: string): MessageEventEnvelope =>
  ({
    occuredAt: '2026-10-22T12:00:00.000Z',
    transformedEvent: {
      addressee,
      meaning: {
        objectType:
          'source-buffs:consumable:speed-potion:2026-10-22T12:00:00.000Z',
        state: {
          mode: 'temporary',
          source: 'consumable:speed-potion',
          observedAt: '2026-10-22T12:00:00.000Z',
          validTill: '2026-10-22T13:00:00.000Z',
          effects: [],
        },
      },
    },
  }) as unknown as MessageEventEnvelope;

describe('90 persistence: current buffs projection', () => {
  test('records consumables for the player who cooked, and ignores strangers', async () => {
    const recorded: string[] = [];
    const handler = createProjectCurrentBuffsHandler(
      {
        recordConsumableApplication: (playerId: string): void => {
          recorded.push(playerId);
        },
      } as unknown as BuffsRepository,
      ourPlayer,
    );

    await handler.handle(cooked('@teammate_one'));
    await handler.handle(cooked('@somebody_else'));

    expect(recorded).toEqual(['@teammate_one']);
  });
});
