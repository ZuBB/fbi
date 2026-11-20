import type {
  BadCatchesRepository,
  NewBadCatch,
} from '../../../../infra/db/index.js';
import { isFishingBotName } from '../../../../shared/constants/chat.js';
import { SECONDS_PER_MINUTE } from '../../../../shared/constants/time.js';
import {
  MUTE_PENALTY,
  COOLDOWN_PENALTY,
  UNKNOWN_PENALTY,
  UNKNOWN_VARIANT,
  type BadCatchMeaningState,
} from '../../../../shared/protocol/bad-catch.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';

type RecordBadCatchOptions = {
  badCatches: BadCatchesRepository;
  findOwnPlayer: PlayerLookup;
  logger?: Logger;
  now: () => Date;
};

const HANDLER_NAME = 'record-bad-catch';
const BAD_CATCH_TYPES = new Set<string>([
  BotsMessageType.FISHING_MUTE_PENALTY,
  BotsMessageType.FISHING_COOLDOWN_PENALTY,
]);
const LOGIN_PREFIX_PATTERN = /^@/u;

const toNewBadCatch = (
  data: MessageEventEnvelope,
  addressee: string,
  state: BadCatchMeaningState,
  options: RecordBadCatchOptions,
): NewBadCatch => ({
  messageId: data.messageId,
  playerLogin: addressee.replace(LOGIN_PREFIX_PATTERN, '').toLowerCase(),
  playerId: options.findOwnPlayer(addressee),
  penalty: state.penalty,
  variant: state.variant,
  muteSeconds:
    state.penalty === MUTE_PENALTY
      ? Math.round(state.durationMinutes * SECONDS_PER_MINUTE)
      : null,
  cooldownMultiplier:
    state.penalty === COOLDOWN_PENALTY ? state.cooldownMultiplier : null,
  text: data.transformedEvent.message,
  occurredAt: data.occuredAt,
  createdAt: options.now().toISOString(),
});

const logRecorded = (
  logger: Logger | undefined,
  badCatch: NewBadCatch,
  recorded: boolean,
): void => {
  const details = {
    messageId: badCatch.messageId,
    player: badCatch.playerLogin,
    playerId: badCatch.playerId,
    penalty: badCatch.penalty,
    variant: badCatch.variant,
    caughtAt: badCatch.occurredAt,
  };
  if (!recorded) {
    logger?.debug('Bad catch already recorded', details);
    return;
  }
  if (
    badCatch.penalty === UNKNOWN_PENALTY ||
    badCatch.variant === UNKNOWN_VARIANT
  ) {
    logger?.warn('Recorded a bad catch of an unknown kind', {
      ...details,
      message: badCatch.text,
    });
    return;
  }
  logger?.info('Recorded a bad catch', details);
};

// Every player's bad catches are kept; only ours get a player ID.
export function createRecordBadCatchCase(
  options: RecordBadCatchOptions,
): MessageHandler {
  const { badCatches, logger } = options;

  return {
    name: HANDLER_NAME,
    handle(data: MessageEventEnvelope): MessageHandlerResult {
      const { addressee, author, meaning, message, messageType } =
        data.transformedEvent;
      if (!messageType || !BAD_CATCH_TYPES.has(messageType)) return data;
      if (!isFishingBotName(author)) return data;
      if (!addressee || !meaning) {
        logger?.warn('Skipped a bad catch without an addressee or meaning', {
          messageId: data.messageId,
          messageType,
          message,
        });
        return data;
      }

      const badCatch = toNewBadCatch(
        data,
        addressee,
        meaning.state as BadCatchMeaningState,
        options,
      );
      logRecorded(logger, badCatch, badCatches.record(badCatch));
      return data;
    },
  };
}
