import { runtimeConfig } from '../../../shared/config/runtime.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

type CreateEnqueueFlippedBoatSailCommandHandlerOptions = {
  logger?: LoggerInstance;
  scheduler: MessageScheduler;
};

const HANDLER_NAME = 'enqueue-flipped-boat-sail-command';
const SAIL_COMMAND = 'виплисти';

const isForConfiguredPlayer = (addressee: string | null) => {
  const configuredAddressee = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

  return addressee?.toLowerCase() === configuredAddressee;
};

export function createEnqueueFlippedBoatSailCommandHandler({
  logger,
  scheduler,
}: CreateEnqueueFlippedBoatSailCommandHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { messageType, addressee } = data.transformedEvent;
      if (!isForConfiguredPlayer(addressee) || messageType !== BotsMessageType.PUSHED_TO_SHORE) {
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
