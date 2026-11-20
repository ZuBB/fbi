import { MILLISECONDS_PER_MINUTE } from '../../../../shared/constants/time.js';
import {
  MUTE_PENALTY,
  type BadCatchMeaningState,
} from '../../../../shared/protocol/bad-catch.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';

const HANDLER_NAME = 'pause-for-fishing-mute';
const PAUSE_REASON = BotsMessageType.FISHING_MUTE_PENALTY;
// TODO: maybe useless once twitch-timeout pauses cover the end race; check
// the logs. Twitch lifted a mute up to 0.7 s after a pause of the stated length.
export const MUTE_END_MARGIN_MS = 1_000;

export function createPauseForFishingMuteHandler(options: {
  findOwnPlayer: PlayerLookup;
  logger?: Logger;
  scheduler: MessageScheduler;
}): MessageHandler {
  const { findOwnPlayer, logger, scheduler } = options;

  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { addressee, meaning, message, messageType } =
        data.transformedEvent;
      const playerId =
        messageType === BotsMessageType.FISHING_MUTE_PENALTY
          ? findOwnPlayer(addressee)
          : null;
      if (!playerId) {
        return data;
      }

      const state =
        meaning?.objectType === BotsMessageType.FISHING_MUTE_PENALTY
          ? (meaning.state as BadCatchMeaningState)
          : null;
      if (state?.penalty !== MUTE_PENALTY) {
        logger?.warn('Ignored a bad catch without a readable mute', {
          messageId: data.messageId,
          playerId,
          variant: state?.variant ?? null,
          message,
        });
        return data;
      }

      const until = new Date(
        scheduler.nowMs() +
          state.durationMinutes * MILLISECONDS_PER_MINUTE +
          MUTE_END_MARGIN_MS,
      );
      await scheduler.pauseAllUntil(PAUSE_REASON, until, playerId);
      logger?.info('Paused a muted player', {
        messageId: data.messageId,
        playerId,
        variant: state.variant,
        durationMinutes: state.durationMinutes,
        caughtAt: data.occuredAt,
        until: until.toISOString(),
      });
      return data;
    },
  };
}
