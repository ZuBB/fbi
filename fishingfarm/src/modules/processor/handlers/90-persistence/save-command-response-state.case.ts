import type { StatesRepository } from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { getCommandResponseStateObjectType } from '../../../../shared/protocol/command-response-state.js';
import { FishingCommands } from '../../../../shared/protocol/commands/fishing.js';
import { SocialCommands } from '../../../../shared/protocol/commands/social.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

type CreateSaveCommandResponseStateHandlerOptions = {
  logger?: Logger;
  statesRepository: StatesRepository;
};

const HANDLER_NAME = 'save-command-response-state';

const FISHING_RESPONSE_TYPES = new Set<BotsMessageType>([
  BotsMessageType.FISH_ESCAPED,
  BotsMessageType.FISHING_SADNESS,
  BotsMessageType.FISHING_SAFETY,
  BotsMessageType.CAUGHT_FISH_LEGENDARY,
  BotsMessageType.CAUGHT_FISH_EPIC,
  BotsMessageType.CAUGHT_FISH_RARE,
  BotsMessageType.CAUGHT_FISH_REGULAR,
  BotsMessageType.CAUGHT_TRASH,
  BotsMessageType.NEW_SPECIES_CAUGHT,
]);

const COMMAND_BY_RESPONSE_TYPE = new Map<BotsMessageType, string>([
  ...[...FISHING_RESPONSE_TYPES].map(
    (messageType) => [messageType, FishingCommands.FISHING] as const,
  ),
  [BotsMessageType.INTELLIGENCE_RESULT, SocialCommands.SCOUT],
  [BotsMessageType.INTELLIGENCE_NOT_READY, SocialCommands.SCOUT],
]);

export function createSaveCommandResponseStateHandler({
  logger,
  statesRepository,
}: CreateSaveCommandResponseStateHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { addressee, messageType } = data.transformedEvent;

      if (!messageType || !addressee) {
        return data;
      }

      const commandId = COMMAND_BY_RESPONSE_TYPE.get(messageType);

      if (!commandId) {
        return data;
      }

      const nextAllowedAt =
        messageType === BotsMessageType.INTELLIGENCE_NOT_READY
          ? data.transformedEvent.meaning?.state.nextAllowedAt
          : undefined;
      if (
        messageType === BotsMessageType.INTELLIGENCE_NOT_READY &&
        typeof nextAllowedAt !== 'string'
      ) {
        logger?.warn('Ignored malformed scout cooldown response', {
          messageId: data.messageId,
          message: data.transformedEvent.message,
        });
        return data;
      }

      await statesRepository.upsertPlayerState({
        changedAt: data.occuredAt,
        objectType: getCommandResponseStateObjectType(commandId),
        player: addressee,
        state: JSON.stringify({
          commandId,
          lastResponseAt: data.occuredAt,
          ...(typeof nextAllowedAt === 'string' ? { nextAllowedAt } : {}),
        }),
      });

      return data;
    },
  };
}
