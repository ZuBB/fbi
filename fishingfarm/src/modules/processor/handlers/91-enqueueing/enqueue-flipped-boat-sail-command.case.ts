import { runtimeConfig } from '../../../../shared/config/runtime.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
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
      if (position === SHORE_POSITION)
        ensureWaterRecovery(scheduler, {
          position,
          observedAt: data.occuredAt,
          evidence: messageType,
        });

      return data;
    },
  };
}
