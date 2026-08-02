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

type CreateEnqueueFlippedBoatSailCommandHandlerOptions = {
  logger?: Logger;
  scheduler: MessageScheduler;
};

const HANDLER_NAME = 'enqueue-flipped-boat-sail-command';
const { text, cooldownSeconds } = commands[FishingCommands.FISHING];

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

      if (
        isForConfiguredPlayer(addressee) &&
        messageType === BotsMessageType.PUSHED_TO_SHORE
      ) {
        // Temporary processor-side recovery command until boat/location state
        // lets the decider react to flipped-boat broadcasts directly.
        scheduler.urgent.prependMessageToHead(
          commands[FishingCommands.SAIL].text,
        );
        // TODO: `() => Promise.resolve()` is a super dirty workaround...
        scheduler.timed.scheduleMessageAfterSeconds(
          text,
          cooldownSeconds,
          (): Promise<void> => Promise.resolve(),
        );
      }

      return data;
    },
  };
}
