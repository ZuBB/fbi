import type {
  ObservationsRepository,
  PlayersRepository,
} from '../../infra/db/index.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { PAYOUT_BROADCAST_TYPES, PROFILE_CHECK_TYPES } from './evidence.js';
import { readSeaBossWinTakenPart } from './sea-boss-reader.js';

// A week has one result per cup category.
const PAYOUT_BROADCASTS_READ = 4;
const MENTION_PATTERN = /@([a-z0-9_]+)/giu;

const isNamedInPayoutSince = (
  observations: ObservationsRepository,
  login: string | undefined,
  since: number,
): boolean =>
  login !== undefined &&
  observations
    .recent(null, PAYOUT_BROADCAST_TYPES, PAYOUT_BROADCASTS_READ)
    .some(
      (row): boolean =>
        Date.parse(row.occurred_at) > since &&
        [...row.text.matchAll(MENTION_PATTERN)].some(
          ([, named]): boolean => named?.toLowerCase() === login,
        ),
    );

// Whether the profile should be asked again: a quest, an achievement or the
// like since the latest profile reply, a sea boss win the player fought for,
// or a cup result naming the player. Each can pay XP the chat never shows.
export const isProfileStale = (
  observations: ObservationsRepository,
  players: PlayersRepository,
  playerId: string,
): boolean => {
  const profile = observations.latest(playerId, [BotsMessageType.PROFILE]);
  const changed = observations.latest(playerId, PROFILE_CHECK_TYPES);

  if (changed && (!profile || changed.occurred_at > profile.occurred_at)) {
    return true;
  }

  const repliedAt = profile ? Date.parse(profile.occurred_at) : 0;
  const wonAt = readSeaBossWinTakenPart(observations, playerId);
  const login = players.findById(playerId)?.login.toLowerCase();

  return (
    (wonAt !== null && wonAt.getTime() > repliedAt) ||
    isNamedInPayoutSince(observations, login, repliedAt)
  );
};
