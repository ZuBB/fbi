import type { BuffsRepository, StatesRepository } from '../../infra/db/index.js';
import type { StatesTable } from '../../infra/db/schema.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { commands as socialCommands, SocialCommands } from '../../shared/protocol/commands/social.js';
import {
  isLocationScoutCandidateState,
  LOCATION_SCOUT_CANDIDATE_STATE,
  type LocationScoutCandidateState,
} from '../../shared/protocol/location-buffs.js';
import type { LoggerInstance } from '../../shared/services/logger.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { decideLocationMovement } from './location-movement-policy.js';

const getCandidate = (states: StatesTable[]): {
  player: string;
  state: LocationScoutCandidateState;
} | null => {
  const targetPlayer = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();
  const row = states.find((candidate): boolean => (
    candidate.object_type === LOCATION_SCOUT_CANDIDATE_STATE &&
    candidate.player?.toLowerCase() === targetPlayer
  ));
  if (!row?.player) return null;

  const state = parseCandidate(row.state);
  return state ? { player: row.player, state } : null;
};

const parseCandidate = (serialized: string): LocationScoutCandidateState | null => {
  try {
    const value = JSON.parse(serialized) as unknown;
    return isLocationScoutCandidateState(value) ? value : null;
  } catch {
    return null;
  }
};

export const syncLocationMovementDecision = async ({
  buffsRepository,
  logger,
  now = new Date(),
  scheduler,
  states,
  statesRepository,
}: {
  buffsRepository: BuffsRepository;
  logger: LoggerInstance;
  now?: Date;
  scheduler: MessageScheduler;
  states: StatesTable[];
  statesRepository: StatesRepository;
}): Promise<void> => {
  const candidate = getCandidate(states);
  if (!candidate || candidate.state.handledAt) return;

  const decision = decideLocationMovement(
    buffsRepository.getLocationState(now),
    candidate.state.buffs,
    now,
  );
  const handledAt = now.toISOString();

  if (decision.shouldMove) {
    scheduler.urgent.prependMessageToHead(socialCommands[SocialCommands.RELOCATE].text);
  }

  await statesRepository.upsertPlayerState({
    changedAt: candidate.state.observedAt,
    objectType: LOCATION_SCOUT_CANDIDATE_STATE,
    player: candidate.player,
    validTill: new Date(Date.parse(candidate.state.observedAt) + 3 * 60 * 1000).toISOString(),
    state: JSON.stringify({
      ...candidate.state,
      handledAt,
      relocationQueuedAt: decision.shouldMove ? handledAt : null,
    }),
  });
  logger.info({
    event: 'location.scout_evaluated',
    spotName: candidate.state.spotName,
    ...decision,
  }, 'Evaluated scouted location');
};
