import { describe, expect, test } from 'bun:test';

import type { PendingMuteProbe } from '../../../infra/db/index.js';
import { toMuteProbeResolution } from '../mute-probe-outcome.js';

const T0 = Date.parse('2026-11-18T10:00:00.000Z');
const iso = (seconds: number): string =>
  new Date(T0 + seconds * 1_000).toISOString();

const pending = (delivery: PendingMuteProbe['delivery']): PendingMuteProbe => ({
  probe: {
    id: 1,
    bad_catch_id: 1,
    player_id: '@gazdazubb',
    stage: 'start',
    outgoing_command_id: 7,
    scheduled_at: iso(10),
    expires_at: iso(18),
    outcome: 'pending',
    attempted_at: null,
    remaining_seconds: null,
    measured_mute_seconds: null,
    twitch_message: null,
    resolved_at: null,
    created_at: iso(0),
  },
  delivery,
  badCatch: { variant: 'spirit', muteSeconds: 600, occurredAt: iso(0) },
});

const delivered = (
  status: string,
  lastError: string | null = null,
): PendingMuteProbe['delivery'] => ({
  status,
  lastError,
  lastAttemptAt: iso(10.4),
  sentAt: status === 'sent' ? iso(10.7) : null,
});

describe('a mute probe result', () => {
  test('a refused probe measures the mute', () => {
    expect(
      toMuteProbeResolution(
        pending(
          delivered(
            'failed',
            'Message dropped: msg_timedout (You are timed out for 590 more seconds.)',
          ),
        ),
        T0 + 20_000,
      ),
    ).toEqual(
      expect.objectContaining({
        outcome: 'muted',
        attemptedAt: iso(10.4),
        remainingSeconds: 590,
        measuredMuteSeconds: 600.4,
      }),
    );
  });

  test.each([
    ['sent', null, 'not-muted'],
    ['delivery_unknown', 'Did not receive command in time', 'unknown'],
    ['failed', 'Message dropped: msg_duplicate', 'error'],
    ['expired', null, 'not-sent'],
    ['cancelled', null, 'not-sent'],
  ])('%s becomes %s', (status, lastError, outcome) => {
    expect(
      toMuteProbeResolution(pending(delivered(status, lastError)), T0 + 20_000)
        ?.outcome,
    ).toBe(outcome as never);
  });

  test('waits while the probe is on its way', () => {
    expect(
      toMuteProbeResolution(pending(delivered('pending')), T0 + 20_000),
    ).toBeNull();
    expect(
      toMuteProbeResolution(pending(delivered('sending')), T0 + 20_000),
    ).toBeNull();
  });

  test('gives up on a probe nobody claimed', () => {
    expect(
      toMuteProbeResolution(pending(delivered('pending')), T0 + 80_000),
    ).toEqual(
      expect.objectContaining({
        outcome: 'not-sent',
        twitchMessage: 'never claimed',
      }),
    );
  });

  test('a pruned outgoing row is not sent', () => {
    expect(toMuteProbeResolution(pending(null), T0 + 20_000)).toEqual(
      expect.objectContaining({ outcome: 'not-sent' }),
    );
  });
});
