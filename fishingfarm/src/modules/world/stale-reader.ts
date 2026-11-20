import type { ObservationsRepository } from '../../infra/db/index.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { BUFFS_CHANGED_TYPES, PROFILE_CHANGED_TYPES } from './evidence.js';
import type { PlayerWorld } from './world.types.js';

const isNewer = (
  observations: ObservationsRepository,
  playerId: string,
  changedTypes: BotsMessageType[],
  answerTypes: BotsMessageType[],
): boolean => {
  const changed = observations.latest(playerId, changedTypes);
  const answer = observations.latest(playerId, answerTypes);

  return (
    changed !== null && (!answer || changed.occurred_at > answer.occurred_at)
  );
};

// What game news made the last answer out of date: the buffs, or the level,
// which a level-up or a prestige changed after the latest profile.
export const readStale = (
  observations: ObservationsRepository,
  playerId: string,
): PlayerWorld['stale'] =>
  Object.freeze({
    buffs: isNewer(observations, playerId, BUFFS_CHANGED_TYPES, [
      BotsMessageType.BUFFS_SUMMARY,
    ]),
    profile: isNewer(observations, playerId, PROFILE_CHANGED_TYPES, [
      BotsMessageType.PROFILE,
    ]),
  });
