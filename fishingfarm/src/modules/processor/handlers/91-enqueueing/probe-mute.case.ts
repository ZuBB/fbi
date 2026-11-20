import type {
  BadCatchesRepository,
  MuteProbeStage,
  MuteProbesRepository,
} from '../../../../infra/db/index.js';
import { MILLISECONDS_PER_MINUTE } from '../../../../shared/constants/time.js';
import {
  MUTE_PENALTY,
  type MuteMeaningState,
} from '../../../../shared/protocol/bad-catch.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { DeliveryMode } from '../../../../shared/protocol/commands/delivery-mode.js';
import {
  commands as othersCommands,
  OthersCommands,
} from '../../../../shared/protocol/commands/others.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import { parseOutgoingId } from '../../../scheduler/scheduler.utils.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';

type ProbeMuteOptions = {
  badCatches: BadCatchesRepository;
  enabled: boolean;
  findOwnPlayer: PlayerLookup;
  logger?: Logger;
  muteProbes: MuteProbesRepository;
  scheduler: MessageScheduler;
};

type ProbePlan = {
  stage: MuteProbeStage;
  scheduledAtMs: number;
  expiresAtMs: number;
};

type Mute = {
  playerId: string;
  badCatchId: number;
  state: MuteMeaningState;
  caughtAtMs: number;
};

const HANDLER_NAME = 'probe-mute';
const START_STAGE = 'start';
const END_STAGE = 'end';
// Far enough from both ends that the mute has begun and has not yet ended.
const PROBE_OFFSET_MS = 10_000;
// A probe that cannot go out soon after its time says nothing about it.
const PROBE_WINDOW_MS = 8_000;
// No probe may land after the mute should have ended.
const MUTE_END_GUARD_MS = 1_000;
const PROBE_ORIGIN_PREFIX = 'mute-probe';
const PROBE_TEXT_BY_STAGE: Readonly<Record<MuteProbeStage, string>> = {
  [START_STAGE]: othersCommands[OthersCommands.MUTE_PROBE_START].text,
  [END_STAGE]: othersCommands[OthersCommands.MUTE_PROBE_END].text,
};

const toIso = (ms: number): string => new Date(ms).toISOString();

// One probe 10 s into the mute and one 10 s before its end; for the shortest
// mute (1 min) they are 40 s apart.
const planProbes = (caughtAtMs: number, muteMs: number): ProbePlan[] => {
  const endMs = caughtAtMs + muteMs;
  const latestMs = endMs - MUTE_END_GUARD_MS;
  const plans: { stage: MuteProbeStage; scheduledAtMs: number }[] = [
    { stage: START_STAGE, scheduledAtMs: caughtAtMs + PROBE_OFFSET_MS },
    { stage: END_STAGE, scheduledAtMs: endMs - PROBE_OFFSET_MS },
  ];
  return plans
    .filter(({ scheduledAtMs }) => scheduledAtMs < latestMs)
    .map((plan) => ({
      ...plan,
      expiresAtMs: Math.min(plan.scheduledAtMs + PROBE_WINDOW_MS, latestMs),
    }));
};

// Our player's mute with its recorded bad catch, or null when there is
// nothing to probe.
const findMute = (
  data: MessageEventEnvelope,
  options: ProbeMuteOptions,
): Mute | null => {
  const { addressee, meaning, messageType } = data.transformedEvent;
  if (messageType !== BotsMessageType.FISHING_MUTE_PENALTY) return null;
  const playerId = options.findOwnPlayer(addressee);
  const state = meaning?.state as MuteMeaningState | undefined;
  if (!playerId || state?.penalty !== MUTE_PENALTY) return null;

  const badCatch = options.badCatches.findByMessageId(data.messageId);
  if (!badCatch) {
    options.logger?.warn('No bad catch row to probe', {
      messageId: data.messageId,
      playerId,
    });
    return null;
  }
  const caughtAtMs = Date.parse(data.occuredAt);
  return {
    playerId,
    badCatchId: badCatch.id,
    state,
    caughtAtMs: Number.isFinite(caughtAtMs)
      ? caughtAtMs
      : options.scheduler.nowMs(),
  };
};

const scheduleProbe = (
  data: MessageEventEnvelope,
  mute: Mute,
  plan: ProbePlan,
  options: ProbeMuteOptions,
): void => {
  const { logger, muteProbes, scheduler } = options;
  const id = scheduler.probe.appendMessage({
    message: PROBE_TEXT_BY_STAGE[plan.stage],
    playerId: mute.playerId,
    originOccurrenceId: `${PROBE_ORIGIN_PREFIX}:${data.messageId}:${plan.stage}`,
    notBefore: new Date(plan.scheduledAtMs),
    expiresAt: new Date(plan.expiresAtMs),
    deliveryMode: DeliveryMode.BestEffort,
  });
  const outgoingCommandId = parseOutgoingId(id);
  if (outgoingCommandId === null) {
    logger?.error('A mute probe got no outgoing ID', {
      id,
      playerId: mute.playerId,
    });
    return;
  }
  const created = muteProbes.create({
    badCatchId: mute.badCatchId,
    playerId: mute.playerId,
    stage: plan.stage,
    outgoingCommandId,
    scheduledAt: toIso(plan.scheduledAtMs),
    expiresAt: toIso(plan.expiresAtMs),
    createdAt: toIso(scheduler.nowMs()),
  });
  logger?.info(
    created ? 'Scheduled a mute probe' : 'Mute probe already scheduled',
    {
      id,
      playerId: mute.playerId,
      variant: mute.state.variant,
      stage: plan.stage,
      text: PROBE_TEXT_BY_STAGE[plan.stage],
      caughtAt: data.occuredAt,
      muteEndsAt: toIso(
        mute.caughtAtMs + mute.state.durationMinutes * MILLISECONDS_PER_MINUTE,
      ),
      scheduledAt: toIso(plan.scheduledAtMs),
      expiresAt: toIso(plan.expiresAtMs),
    },
  );
};

export function createProbeMuteCase(options: ProbeMuteOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    handle(data: MessageEventEnvelope): MessageHandlerResult {
      const mute = findMute(data, options);
      if (!mute) return data;
      if (!options.enabled) {
        options.logger?.debug('Mute probes are off', {
          messageId: data.messageId,
          playerId: mute.playerId,
        });
        return data;
      }

      const muteMs = mute.state.durationMinutes * MILLISECONDS_PER_MINUTE;
      for (const plan of planProbes(mute.caughtAtMs, muteMs)) {
        scheduleProbe(data, mute, plan, options);
      }
      return data;
    },
  };
}
