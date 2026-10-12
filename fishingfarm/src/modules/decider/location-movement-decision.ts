import type {
  BuffsRepository,
  StatesRepository,
} from '../../infra/db/index.js';
import type { StatesTable } from '../../infra/db/schema.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../shared/constants/time.js';
import {
  commands as socialCommands,
  SocialCommands,
} from '../../shared/protocol/commands/social.js';
import {
  isLocationScoutCandidateState,
  LOCATION_SCOUT_CANDIDATE_STATE,
  SCOUT_CANDIDATE_TTL_MINUTES,
  type LocationScoutCandidateState,
} from '../../shared/protocol/location-buffs.js';
import type { Logger } from '../../shared/services/logger.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { decideLocationMovement } from './location-movement-policy.js';

const RELOCATION_DELAY_SECONDS = 20;
const ONCE_SCHEDULE_TYPE = 'once';

const getCandidate = (
  states: StatesTable[],
): {
  player: string;
  state: LocationScoutCandidateState;
} | null => {
  const targetPlayer = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();
  const row = states.find(
    (candidate): boolean =>
      candidate.object_type === LOCATION_SCOUT_CANDIDATE_STATE &&
      candidate.player?.toLowerCase() === targetPlayer,
  );
  if (!row?.player) return null;

  const state = parseCandidate(row.state);
  return state ? { player: row.player, state } : null;
};

const parseCandidate = (
  serialized: string,
): LocationScoutCandidateState | null => {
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
  logger: Logger;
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
    scheduler.timed.scheduleMessage(
      socialCommands[SocialCommands.RELOCATE].text,
      {
        id: `scout-relocation:${candidate.state.observedAt}`,
        schedule: {
          type: ONCE_SCHEDULE_TYPE,
          at: new Date(
            now.getTime() + RELOCATION_DELAY_SECONDS * MILLISECONDS_PER_SECOND,
          ),
        },
      },
      (): void => {},
    );
  } else {
    buffsRepository.ignoreScoutCandidate(candidate.state.observedAt);
  }

  await statesRepository.upsertPlayerState({
    changedAt: candidate.state.observedAt,
    objectType: LOCATION_SCOUT_CANDIDATE_STATE,
    player: candidate.player,
    validTill: new Date(
      Date.parse(candidate.state.observedAt) +
        SCOUT_CANDIDATE_TTL_MINUTES *
          SECONDS_PER_MINUTE *
          MILLISECONDS_PER_SECOND,
    ).toISOString(),
    state: JSON.stringify({
      ...candidate.state,
      handledAt,
      relocationQueuedAt: decision.shouldMove ? handledAt : null,
    }),
  });
  logger.info('Evaluated scouted location', {
    spotName: candidate.state.spotName,
    ...decision,
  });
};
