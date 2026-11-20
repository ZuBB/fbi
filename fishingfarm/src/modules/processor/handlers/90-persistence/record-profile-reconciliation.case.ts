import type {
  NewProfileReconciliation,
  ObservationRow,
  ObservationsRepository,
  ProfileReconciliationsRepository,
} from '../../../../infra/db/index.js';
import { isFishingBotName } from '../../../../shared/constants/chat.js';
import {
  MILLISECONDS_PER_MINUTE,
  MINUTES_PER_HOUR,
} from '../../../../shared/constants/time.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { Logger } from '../../../../shared/services/logger.js';
import {
  estimateProfile,
  readProfileMeaning,
} from '../../../world/profile-reader.js';
import type { ProfileFact } from '../../../world/world.types.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';

type RecordProfileReconciliationOptions = {
  findOwnPlayer: PlayerLookup;
  logger?: Logger;
  now: () => Date;
  observations: ObservationsRepository;
  reconciliations: ProfileReconciliationsRepository;
};

const HANDLER_NAME = 'record-profile-reconciliation';
// '… | 📖x2 XP (23г58хв)' in a `бафивсе` summary: the time left.
const XP_BOOK_LEFT_PATTERN = /📖x2 XP \((?:(\d+)г)?\s*(?:(\d+)хв)?\)/u;
// '… історія завершена … | Бонус: 2x XP на 24г + значок ⚡': it starts now.
const XP_BOOK_GRANTED_PATTERN = /2x XP на (\d+)г/u;
// Stories this long before the previous reply can still have the buff on.
const XP_BOOK_LOOKBACK_HOURS = 24;
const SHARED_PREFIX = 'shared:';
const UNTYPED = 'untyped';
// Channel-wide news that can pay a player without naming them.
const SHARED_EVENT_TYPES = [
  BotsMessageType.SEA_MONSTER_DEFEATED,
  BotsMessageType.GUILD_RAID_WON,
  BotsMessageType.WEEKLY_CUP_RESULTS,
];

const countEvents = (
  own: ObservationRow[],
  shared: ObservationRow[],
): Record<string, number> => {
  const counts: Record<string, number> = {};
  const add = (key: string): void => {
    counts[key] = (counts[key] ?? 0) + 1;
  };

  for (const row of own) add(row.type ?? UNTYPED);
  for (const row of shared) add(`${SHARED_PREFIX}${row.type ?? UNTYPED}`);

  return counts;
};

const minutesToMs = (hours: number, minutes: number): number =>
  (hours * MINUTES_PER_HOUR + minutes) * MILLISECONDS_PER_MINUTE;

// When the 📖x2 XP buff a buff summary lists runs out; 0 without one.
const summaryXpBookEndsAt = (row: ObservationRow | null): number => {
  const match = row?.text.match(XP_BOOK_LEFT_PATTERN);

  return row && match
    ? Date.parse(row.occurred_at) +
        minutesToMs(Number(match[1] ?? 0), Number(match[2] ?? 0))
    : 0;
};

// When the 📖x2 XP buff a finished story grants runs out; 0 without one.
const storyXpBookEndsAt = (row: ObservationRow): number => {
  const match = row.text.match(XP_BOOK_GRANTED_PATTERN);

  return match
    ? Date.parse(row.occurred_at) + minutesToMs(Number(match[1]), 0)
    : 0;
};

// Whether the latest buff summary, or a story bonus from the day before, puts
// the 📖x2 XP buff past the previous reply.
const wasXpBookActive = (
  observations: ObservationsRepository,
  playerId: string,
  since: string,
  before: string,
): boolean => {
  const summary = observations.latestBefore(
    playerId,
    [BotsMessageType.BUFFS_SUMMARY],
    before,
  );
  const stories = observations.playerEvidenceBetween({
    playerId,
    occurredAfter: new Date(
      Date.parse(since) - minutesToMs(XP_BOOK_LOOKBACK_HOURS, 0),
    ).toISOString(),
    occurredBefore: before,
    types: [BotsMessageType.BOTTLE_QUEST_COMPLETED],
  });
  const endsAt = Math.max(
    summaryXpBookEndsAt(summary),
    ...stories.map(storyXpBookEndsAt),
  );

  return endsAt > Date.parse(since);
};

const gapOf = (actual: ProfileFact, estimated: ProfileFact): number | null =>
  actual.xp === null || estimated.xp === null ? null : actual.xp - estimated.xp;

const logRecorded = (
  logger: Logger | undefined,
  reconciliation: NewProfileReconciliation,
  recorded: boolean,
): void => {
  const { actual, estimated } = reconciliation;
  const details = {
    messageId: reconciliation.messageId,
    playerId: reconciliation.playerId,
    xpGap: reconciliation.xpGap,
    xp: actual.xp,
    estimatedXp: estimated.xp,
    shownXp: reconciliation.shownXp,
    xpBookActive: reconciliation.xpBookActive,
    level: actual.level,
    estimatedLevel: estimated.level,
    prestige: `${actual.prestigeLevel}/${actual.extendedPrestigeLevel}`,
    estimatedPrestige: `${estimated.prestigeLevel}/${estimated.extendedPrestigeLevel}`,
    since: reconciliation.previousRepliedAt,
    events: reconciliation.events,
  };

  if (!recorded) {
    logger?.debug('Profile reconciliation already recorded', details);
    return;
  }

  if (
    actual.level !== estimated.level ||
    actual.prestigeLevel !== estimated.prestigeLevel ||
    actual.extendedPrestigeLevel !== estimated.extendedPrestigeLevel
  ) {
    logger?.warn('Profile reply changed levels the chat never showed', details);
    return;
  }

  logger?.info(
    reconciliation.xpGap === 0
      ? 'Profile reply matched the XP estimate'
      : 'Profile reply differs from the XP estimate',
    details,
  );
};

// Each profile reply of our players is compared with what the world believed
// just before it, so XP the chat never names can be traced to what paid it.
// It runs before the reply is recorded, and reads only what came earlier.
export function createRecordProfileReconciliationCase(
  options: RecordProfileReconciliationOptions,
): MessageHandler {
  const { findOwnPlayer, logger, now, observations, reconciliations } = options;

  return {
    name: HANDLER_NAME,
    handle(data: MessageEventEnvelope): MessageHandlerResult {
      const { addressee, author, meaning, messageType } = data.transformedEvent;

      if (
        messageType !== BotsMessageType.PROFILE ||
        !isFishingBotName(author)
      ) {
        return data;
      }

      const playerId = findOwnPlayer(addressee);
      const actual = readProfileMeaning(meaning?.state);

      if (!playerId || !actual) {
        return data;
      }

      const estimate = estimateProfile(observations, playerId, data.occuredAt);

      if (!estimate) {
        logger?.debug('No earlier profile reply to reconcile with', {
          messageId: data.messageId,
          playerId,
        });
        return data;
      }

      const since = estimate.reply.occurred_at;
      const reconciliation: NewProfileReconciliation = {
        messageId: data.messageId,
        playerId,
        repliedAt: data.occuredAt,
        previousMessageId: estimate.reply.message_id,
        previousRepliedAt: since,
        estimated: estimate.profile,
        actual,
        xpGap: gapOf(actual, estimate.profile),
        shownXp: estimate.shownXp,
        xpBookActive: wasXpBookActive(
          observations,
          playerId,
          since,
          data.occuredAt,
        ),
        events: countEvents(
          observations.playerEvidenceBetween({
            playerId,
            occurredAfter: since,
            occurredBefore: data.occuredAt,
          }),
          observations.sharedEvidenceBetween(
            SHARED_EVENT_TYPES,
            since,
            data.occuredAt,
          ),
        ),
        createdAt: now().toISOString(),
      };

      logRecorded(
        logger,
        reconciliation,
        reconciliations.record(reconciliation),
      );
      return data;
    },
  };
}
