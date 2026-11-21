import { describe, expect, test } from 'bun:test';

import type { PlayerControl } from '../../dispatcher/player-control.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import { ControlEngine } from '../control-engine.js';
import {
  createControlMessageHandler,
  createNextCommandEvent,
} from '../control-service.js';
import { createOverlayLink } from '../overlay-link.js';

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

describe('control message handler', () => {
  test('hands a screenshot answer to the overlay link and echoes nothing', () => {
    const overlay = createOverlayLink();
    const received: unknown[] = [];
    const sent: unknown[] = [];
    overlay.onScreenshot((result) => received.push(result));
    const handle = createControlMessageHandler({
      broadcast: (event) => sent.push(event),
      drills: {} as PlayerControl,
      engine: new ControlEngine(),
      overlay,
    });
    const result = {
      type: 'screenshot.result' as const,
      requestId: 'request-1',
      ok: true,
      image: 'data:image/jpeg;base64,AAAA',
    };

    handle({ send: (event) => sent.push(event) }, result);

    expect(received).toEqual([result]);
    expect(sent).toEqual([]);
  });
});
