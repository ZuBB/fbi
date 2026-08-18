import { runtimeConfig } from '../../../../shared/config/runtime.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  commands,
  FishingCommands,
} from '../../../../shared/protocol/commands/fishing.js';
import {
  positionFromEvidence,
  SHORE_POSITION,
  WATER_POSITION,
} from '../../../../shared/protocol/player-water-position.js';
import type { Logger } from '../../../../shared/services/logger.js';
import {
  ensureWaterRecovery,
  stopWaterRecovery,
} from '../../../decider/water-recovery.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

type CreateEnqueueFlippedBoatSailCommandHandlerOptions = {
  logger?: Logger;
  scheduler: MessageScheduler;
};

const HANDLER_NAME = 'enqueue-flipped-boat-sail-command';
const RETURN_COMMAND_RESPONSE_WINDOW_MS = 30_000;
const RETURN_RESPONSE_TYPES = new Set<BotsMessageType>([
  BotsMessageType.END_FISHING,
  BotsMessageType.RETURN_FROM_FISHING,
]);

const isForConfiguredPlayer = (addressee: string | null): boolean => {
  // TODO we need to ensure that senderUsername is a lowercase string somewhere else
  const configuredAddressee =
    `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

  return addressee === configuredAddressee;
};

export function createEnqueueFlippedBoatSailCommandHandler(
  params: CreateEnqueueFlippedBoatSailCommandHandlerOptions,
): MessageHandler {
  const { scheduler } = params;

  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { messageType, addressee } = data.transformedEvent;

      if (!messageType || !isForConfiguredPlayer(addressee)) return data;
      const position = positionFromEvidence(messageType);
      if (position === WATER_POSITION) stopWaterRecovery(scheduler);
      if (position === SHORE_POSITION) {
        const isHumanReturn =
          RETURN_RESPONSE_TYPES.has(messageType) &&
          !scheduler.wasCommandDeliveryAttemptedRecently({
            channel: data.originalEvent.channel,
            message: commands[FishingCommands.RETURN].text,
            observedAt: data.occuredAt,
            withinMs: RETURN_COMMAND_RESPONSE_WINDOW_MS,
          });
        if (isHumanReturn) {
          stopWaterRecovery(scheduler);
          return data;
        }
        ensureWaterRecovery(scheduler, {
          position,
          observedAt: data.occuredAt,
          evidence: messageType,
        });
      }

      return data;
    },
  };
}
