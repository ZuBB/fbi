import type {
  MuteProbeOutcome,
  MuteProbeResolution,
  PendingMuteProbe,
} from '../../infra/db/index.js';
import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import { readTimedOutSeconds } from '../chatter/decisions/twitch-timeout.decision.js';

type Delivery = NonNullable<PendingMuteProbe['delivery']>;
type ResolutionBase = Omit<MuteProbeResolution, 'outcome'>;

const TIMED_OUT_REASON = 'msg_timedout';
const FAILED_STATUS = 'failed';
const PENDING_STATUS = 'pending';
const MUTED_OUTCOME = 'muted';
const ERROR_OUTCOME = 'error';
const NOT_SENT_OUTCOME = 'not-sent';
const GONE_MESSAGE = 'outgoing row is gone';
const NEVER_CLAIMED_MESSAGE = 'never claimed';
// A probe still pending this long after its expiry was never claimed, such
// as while the twitch runtime was down.
const UNCLAIMED_GRACE_MS = 60_000;
// Statuses that settle a probe without measuring anything.
const OUTCOME_BY_STATUS: Readonly<
  Record<string, Exclude<MuteProbeOutcome, 'pending'>>
> = {
  sent: 'not-muted',
  delivery_unknown: 'unknown',
  expired: NOT_SENT_OUTCOME,
  cancelled: NOT_SENT_OUTCOME,
  rejected: NOT_SENT_OUTCOME,
  skipped: NOT_SENT_OUTCOME,
};

const secondsBetween = (fromIso: string, toIso: string): number | null => {
  const ms = Date.parse(toIso) - Date.parse(fromIso);
  return Number.isFinite(ms) ? ms / MILLISECONDS_PER_SECOND : null;
};

// Twitch's refusal names the seconds left; with the time since the catch
// that is the whole mute.
const fromFailure = (
  pending: PendingMuteProbe,
  delivery: Delivery,
  base: ResolutionBase,
): MuteProbeResolution => {
  const lastError = delivery.lastError ?? '';
  if (!lastError.includes(TIMED_OUT_REASON)) {
    return { ...base, outcome: ERROR_OUTCOME };
  }
  const remainingSeconds = readTimedOutSeconds(lastError);
  const elapsedSeconds =
    pending.badCatch && delivery.lastAttemptAt
      ? secondsBetween(pending.badCatch.occurredAt, delivery.lastAttemptAt)
      : null;
  return {
    ...base,
    outcome: MUTED_OUTCOME,
    remainingSeconds,
    measuredMuteSeconds:
      remainingSeconds !== null && elapsedSeconds !== null
        ? elapsedSeconds + remainingSeconds
        : null,
  };
};

const isUnclaimed = (pending: PendingMuteProbe, nowMs: number): boolean =>
  pending.delivery?.status === PENDING_STATUS &&
  nowMs > Date.parse(pending.probe.expires_at) + UNCLAIMED_GRACE_MS;

// What a pending probe's send says about the mute, or null while it is
// still on its way.
export const toMuteProbeResolution = (
  pending: PendingMuteProbe,
  nowMs: number,
): MuteProbeResolution | null => {
  const { delivery } = pending;
  const base: ResolutionBase = {
    attemptedAt: delivery?.lastAttemptAt ?? delivery?.sentAt ?? null,
    remainingSeconds: null,
    measuredMuteSeconds: null,
    twitchMessage: delivery?.lastError ?? null,
    resolvedAt: new Date(nowMs).toISOString(),
  };

  if (!delivery) {
    return { ...base, outcome: NOT_SENT_OUTCOME, twitchMessage: GONE_MESSAGE };
  }
  if (delivery.status === FAILED_STATUS) {
    return fromFailure(pending, delivery, base);
  }
  const outcome = OUTCOME_BY_STATUS[delivery.status];
  if (outcome) {
    return {
      ...base,
      outcome,
      twitchMessage: delivery.lastError ?? delivery.status,
    };
  }
  return isUnclaimed(pending, nowMs)
    ? {
        ...base,
        outcome: NOT_SENT_OUTCOME,
        twitchMessage: NEVER_CLAIMED_MESSAGE,
      }
    : null;
};
