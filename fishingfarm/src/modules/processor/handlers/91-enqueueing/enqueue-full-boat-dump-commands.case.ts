import { runtimeConfig } from '../../../../shared/config/runtime.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  commands,
  FishingCommands,
} from '../../../../shared/protocol/commands/fishing.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

type CreateEnqueueFullBoatDumpCommandsHandlerOptions = {
  logger?: Logger;
  scheduler: MessageScheduler;
};

const HANDLER_NAME = 'enqueue-full-boat-dump-commands';
// Temporary processor-side escape hatch until boat capacity becomes proper state
// that the decider can react to directly.
const RETURN_COMMAND = commands[FishingCommands.RETURN].text;

const isFullBoatCatchForConfiguredPlayer = (
  event: MessageEventEnvelope,
): boolean => {
  const { addressee, meaning } = event.transformedEvent;
  const configuredAddressee =
    `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

  return (
    addressee?.toLowerCase() === configuredAddressee &&
    meaning?.objectType === BotsMessageType.CAUGHT_FISH &&
    meaning.state.isBoatFull === true
  );
};

export function createEnqueueFullBoatDumpCommandsHandler({
  logger,
  scheduler,
}: CreateEnqueueFullBoatDumpCommandsHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      if (!isFullBoatCatchForConfiguredPlayer(data)) {
        return data;
      }

      scheduler.urgent.appendMessage(RETURN_COMMAND);

      logger?.info('Enqueued full boat return command', {
        addressee: data.transformedEvent.addressee,
        messageId: data.messageId,
      });

      return data;
    },
  };
}
