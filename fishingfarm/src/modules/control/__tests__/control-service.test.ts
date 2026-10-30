import { describe, expect, test } from 'bun:test';

import type { MessageScheduler } from '../../scheduler/index.js';
import { createNextCommandEvent } from '../control-service.js';

describe('next command event', () => {
  test('returns an empty event when the scheduler has no candidate', () => {
    const scheduler = {
      inspect: () => ({ nextCandidate: null }),
    } as unknown as MessageScheduler;

    expect(createNextCommandEvent(scheduler)).toEqual({
      type: 'scheduler.next-command',
      command: null,
      sendAt: null,
    });
  });

  test('uses the later of inspection and throttle timestamps', () => {
    const inspectedAt = new Date('2026-08-01T12:00:00.000Z');
    const nextAttemptAt = new Date('2026-08-01T12:00:01.000Z');
    const scheduler = {
      inspect: () => ({
        inspectedAt,
        throttle: { nextAttemptAt },
        nextCandidate: { message: 'розвідка' },
      }),
    } as unknown as MessageScheduler;

    expect(createNextCommandEvent(scheduler)).toEqual({
      type: 'scheduler.next-command',
      command: 'розвідка',
      sendAt: nextAttemptAt.toISOString(),
    });
  });
});
