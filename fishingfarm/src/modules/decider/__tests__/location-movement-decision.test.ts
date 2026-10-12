import { describe, expect, test } from 'bun:test';

import type {
  BuffsRepository,
  StatesRepository,
} from '../../../infra/db/index.js';
import type { StatesTable } from '../../../infra/db/schema.js';
import {
  SocialCommands,
  commands as socialCommands,
} from '../../../shared/protocol/commands/social.js';
import type { Logger } from '../../../shared/services/logger.js';
import type {
  MessageScheduler,
  TimedMessageOptions,
} from '../../scheduler/index.js';
import { syncLocationMovementDecision } from '../location-movement-decision.js';

describe('syncLocationMovementDecision', () => {
  test('schedules relocation after 20 seconds once and marks the candidate handled', async () => {
    const messages: { message: string; options: TimedMessageOptions }[] = [];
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
      logger: { info: () => undefined } as unknown as Logger,
      now: new Date('2026-07-12T10:01:00.000Z'),
      scheduler: {
        timed: {
          scheduleMessage: (message: string, options: TimedMessageOptions) =>
            messages.push({ message, options }),
        },
      } as unknown as MessageScheduler,
      states: [row],
      statesRepository,
    };

    await syncLocationMovementDecision(options);
    await syncLocationMovementDecision(options);

    expect(messages).toEqual([
      {
        message: socialCommands[SocialCommands.RELOCATE].text,
        options: {
          id: 'scout-relocation:2026-07-12T10:00:00.000Z',
          schedule: {
            type: 'once',
            at: new Date('2026-07-12T10:01:20.000Z'),
          },
        },
      },
    ]);
    expect(JSON.parse(row.state)).toMatchObject({
      handledAt: '2026-07-12T10:01:00.000Z',
      relocationQueuedAt: '2026-07-12T10:01:00.000Z',
    });
  });

  test('marks a rejected scouting candidate ignored', async () => {
    const ignored: string[] = [];
    const row: StatesTable = {
      changed_at: '2026-07-12T10:00:00.000Z',
      object_type: 'location-scout-candidate',
      player: '@gazdazubb',
      valid_till: '2026-07-12T10:03:00.000Z',
      state: JSON.stringify({
        buffs: [{ type: 'money', value: 1 }],
        handledAt: null,
        observedAt: '2026-07-12T10:00:00.000Z',
        relocationQueuedAt: null,
        seed: null,
        spotEmoji: null,
        spotName: 'Weak spot',
      }),
    };
    const statesRepository = {
      upsertPlayerState: (next: { state: string }) => {
        row.state = next.state;
        return Promise.resolve();
      },
    } as unknown as StatesRepository;

    await syncLocationMovementDecision({
      buffsRepository: {
        getLocationState: () => ({
          kind: 'active',
          startedAt: '2026-07-12T09:00:00.000Z',
          buffs: [{ type: 'cooldown', value: 100 }],
        }),
        ignoreScoutCandidate: (startedAt: string) => ignored.push(startedAt),
      } as unknown as BuffsRepository,
      logger: { info: () => undefined } as unknown as Logger,
      now: new Date('2026-07-12T10:01:00.000Z'),
      scheduler: {
        timed: {
          scheduleMessage: () => {
            throw new Error('Rejected candidates must not schedule relocation');
          },
        },
      } as unknown as MessageScheduler,
      states: [row],
      statesRepository,
    });

    expect(ignored).toEqual(['2026-07-12T10:00:00.000Z']);
    expect(JSON.parse(row.state)).toMatchObject({
      handledAt: '2026-07-12T10:01:00.000Z',
      relocationQueuedAt: null,
    });
  });
});
