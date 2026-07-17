import { describe, expect, test } from 'bun:test';

import type { BuffsRepository, StatesRepository } from '../../../infra/db/index.js';
import type { StatesTable } from '../../../infra/db/schema.js';
import { SocialCommands, commands as socialCommands } from '../../../shared/protocol/commands/social.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import { syncLocationMovementDecision } from '../location-movement-decision.js';

describe('syncLocationMovementDecision', () => {
  test('queues relocation once and marks the scouting candidate handled', async () => {
    const messages: string[] = [];
    const row: StatesTable = {
      changed_at: '2026-07-12T10:00:00.000Z',
      object_type: 'location-scout-candidate',
      player: '@gazdazubb',
      valid_till: '2026-07-12T10:03:00.000Z',
      state: JSON.stringify({
        buffs: [{ type: 'cooldown', value: 15 }],
        handledAt: null,
        observedAt: '2026-07-12T10:00:00.000Z',
        relocationQueuedAt: null,
        seed: null,
        spotEmoji: '❄️',
        spotName: 'Крижане джерело',
      }),
    };
    const statesRepository = {
      upsertPlayerState: (next: { state: string }) => {
        row.state = next.state;
        return Promise.resolve();
      },
    } as unknown as StatesRepository;
    const options = {
      buffsRepository: {
        getLocationState: () => ({ kind: 'none', buffs: [] }),
      } as unknown as BuffsRepository,
      logger: { info: () => undefined } as unknown as LoggerInstance,
      now: new Date('2026-07-12T10:01:00.000Z'),
      scheduler: {
        urgent: {
          prependMessageToHead: (message: string) => messages.push(message),
        },
      } as unknown as MessageScheduler,
      states: [row],
      statesRepository,
    };

    await syncLocationMovementDecision(options);
    await syncLocationMovementDecision(options);

    expect(messages).toEqual([socialCommands[SocialCommands.RELOCATE].text]);
    expect(JSON.parse(row.state)).toMatchObject({
      handledAt: '2026-07-12T10:01:00.000Z',
      relocationQueuedAt: '2026-07-12T10:01:00.000Z',
    });
  });
});
