import { MILLISECONDS_PER_MINUTE } from '../../../../shared/constants/time.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';

const HANDLER_NAME = 'pause-for-fishing-sadness';
const PAUSE_REASON = BotsMessageType.FISHING_SADNESS;

export function createPauseForFishingSadnessHandler(options: {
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
        messageType === BotsMessageType.FISHING_SADNESS
          ? findOwnPlayer(addressee)
          : null;
      if (!playerId) {
        return data;
      }

      const durationMinutes =
        meaning?.objectType === BotsMessageType.FISHING_SADNESS
          ? meaning.state.durationMinutes
          : undefined;
      if (
        typeof durationMinutes !== 'number' ||
        !Number.isFinite(durationMinutes) ||
        durationMinutes <= 0
      ) {
        logger?.warn('Ignored malformed fishing sadness mute', {
          messageId: data.messageId,
          message,
        });
        return data;
      }

      await scheduler.pauseAllUntil(
        PAUSE_REASON,
        new Date(scheduler.nowMs() + durationMinutes * MILLISECONDS_PER_MINUTE),
        playerId,
      );
      return data;
    },
  };
}
