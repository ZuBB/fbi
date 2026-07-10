import { runtimeConfig } from '../../../shared/config/runtime.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';
import type { MessageScheduler } from '../../scheduler/index.js';

type CreateEnqueueFlippedBoatSailCommandHandlerOptions = {
  logger?: LoggerInstance;
  scheduler: MessageScheduler;
};

const HANDLER_NAME = 'enqueue-flipped-boat-sail-command';
const SAIL_COMMAND = 'виплисти';
const FLIPPED_BOAT_MARKERS = [
  'Прибило до берега',
  'Хвиля перевернула човен',
] as const;

const isForConfiguredPlayer = (event: MessageEventEnvelope) => {
  const configuredAddressee = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

  return event.transformedEvent.addressee?.toLowerCase() === configuredAddressee;
};

export const isFlippedBoatMessage = (message: string) => {
  return FLIPPED_BOAT_MARKERS.some((marker) => message.includes(marker));
};

export function createEnqueueFlippedBoatSailCommandHandler({
  logger,
  scheduler,
}: CreateEnqueueFlippedBoatSailCommandHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      if (!isForConfiguredPlayer(data) || !isFlippedBoatMessage(data.transformedEvent.message)) {
        return data;
      }

      // Temporary processor-side recovery command until boat/location state
      // lets the decider react to flipped-boat broadcasts directly.
      scheduler.urgent.prependMessageToHead(SAIL_COMMAND);

      logger?.info('Enqueued flipped boat sail command', {
        addressee: data.transformedEvent.addressee,
        messageId: data.messageId,
      });

      return data;
    },
  };
}
