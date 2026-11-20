import {
  MuteProbesRepository,
  type AppDatabase,
  type MuteProbeResolution,
  type PendingMuteProbe,
} from '../../infra/db/index.js';
import type { Logger, ServiceLifecycle } from '../../shared/index.js';
import { toMuteProbeResolution } from './mute-probe-outcome.js';

const RESOLVE_INTERVAL_MS = 5_000;
const MUTED_OUTCOME = 'muted';
const OUTGOING_ID_PREFIX = 'out:';

const logResolution = (
  logger: Logger,
  pending: PendingMuteProbe,
  resolution: MuteProbeResolution,
): void => {
  const { badCatch, probe } = pending;
  const details = {
    probeId: probe.id,
    outgoingId: `${OUTGOING_ID_PREFIX}${probe.outgoing_command_id}`,
    playerId: probe.player_id,
    variant: badCatch?.variant ?? null,
    stage: probe.stage,
    statedMuteSeconds: badCatch?.muteSeconds ?? null,
    caughtAt: badCatch?.occurredAt ?? null,
    scheduledAt: probe.scheduled_at,
    attemptedAt: resolution.attemptedAt,
    outcome: resolution.outcome,
    remainingSeconds: resolution.remainingSeconds,
    measuredMuteSeconds: resolution.measuredMuteSeconds,
    twitchMessage: resolution.twitchMessage,
  };
  const summary = `Mute probe ${probe.player_id} ${details.variant ?? '?'} ${probe.stage}: ${resolution.outcome}`;
  // Anything but a refused probe questions the mute, so it stands out.
  if (resolution.outcome === MUTED_OUTCOME) logger.info(summary, details);
  else logger.warn(summary, details);
};

// Reads each mute probe's send once Twitch has answered it.
export const createMuteProbeResolverService = (options: {
  db: AppDatabase;
  logger: Logger;
  now?: () => number;
}): ServiceLifecycle & { tick(): void } => {
  const { db, logger } = options;
  const now = options.now ?? Date.now;
  const probes = new MuteProbesRepository(db);
  let timer: ReturnType<typeof setInterval> | null = null;

  const tick = (): void => {
    for (const pending of probes.listPendingWithDelivery()) {
      const resolution = toMuteProbeResolution(pending, now());
      if (!resolution) continue;
      probes.resolve(pending.probe.id, resolution);
      logResolution(logger, pending, resolution);
    }
  };

  const safeTick = (): void => {
    try {
      tick();
    } catch (error) {
      logger.error('Failed to resolve mute probes', { error });
    }
  };

  return {
    tick,
    async start(): Promise<void> {
      safeTick();
      timer = setInterval(safeTick, RESOLVE_INTERVAL_MS);
    },
    async stop(): Promise<void> {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
};
