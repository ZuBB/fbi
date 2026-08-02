import { describe, expect, test } from 'bun:test';

import type { ControlEvent } from '../../../shared/protocol/control.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import { ControlEngine } from '../control-engine.js';
import {
  createControlMessageHandler,
  createNextCommandEvent,
} from '../control-service.js';

const logger = createNoopLogger();

describe('control message handler', () => {
  test('queues a trimmed manual command and acknowledges it', () => {
    const queued: string[] = [];
    const sent: ControlEvent[] = [];
    const scheduler = {
      urgent: {
        prependMessageToHead: (message: string): string => {
          queued.push(message);
          return '1';
        },
      },
    } as MessageScheduler;
    const handle = createControlMessageHandler({
      broadcast() {},
      engine: new ControlEngine(),
      logger,
      scheduler,
    });
    handle(
      {
        send: (event): void => {
          sent.push(event);
        },
      },
      {
        type: 'chat.command',
        command: '  !fish  ',
      },
    );
    expect(queued).toEqual(['!fish']);
    expect(sent[0]).toEqual(expect.objectContaining({ level: 'info' }));
  });

  test('rejects an empty manual command', () => {
    const sent: ControlEvent[] = [];
    const scheduler = {
      urgent: {
        prependMessageToHead: (): never => {
          throw new Error('must not queue');
        },
      },
    } as unknown as MessageScheduler;
    const handle = createControlMessageHandler({
      broadcast() {},
      engine: new ControlEngine(),
      logger,
      scheduler,
    });
    handle(
      {
        send: (event): void => {
          sent.push(event);
        },
      },
      {
        type: 'chat.command',
        command: '   ',
      },
    );
    expect(sent[0]).toEqual(expect.objectContaining({ level: 'warn' }));
  });
});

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

  test('uses the latest candidate, schedule, and throttle timestamp', () => {
    const inspectedAt = new Date('2026-08-01T12:00:00.000Z');
    const scheduledAt = new Date('2026-08-01T12:04:00.000Z');
    const nextAttemptAt = new Date('2026-08-01T12:05:00.000Z');
    const scheduler = {
      inspect: () => ({
        inspectedAt,
        throttle: { nextAttemptAt },
        nextCandidate: {
          message: 'розвідка',
          scheduledAt,
          eligibleAt: scheduledAt,
        },
      }),
    } as unknown as MessageScheduler;

    expect(createNextCommandEvent(scheduler)).toEqual({
      type: 'scheduler.next-command',
      command: 'розвідка',
      sendAt: nextAttemptAt.toISOString(),
    });
  });

  test('uses a future candidate eligibility timestamp', () => {
    const eligibleAt = new Date('2026-08-01T12:03:00.000Z');
    const scheduler = {
      inspect: () => ({
        inspectedAt: new Date('2026-08-01T12:00:00.000Z'),
        throttle: { nextAttemptAt: new Date('2026-08-01T12:00:02.000Z') },
        nextCandidate: { message: '!fish', eligibleAt },
      }),
    } as unknown as MessageScheduler;

    expect(createNextCommandEvent(scheduler).sendAt).toBe(
      eligibleAt.toISOString(),
    );
  });
});
