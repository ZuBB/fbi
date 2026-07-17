import type { BuffsRepository } from '../../../infra/db/index.js';
import { runtimeConfig } from '../../../shared/config/runtime.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import { commands as socialCommands, SocialCommands } from '../../../shared/protocol/commands/social.js';
import type { LocationBuffMeaningState } from '../../../shared/protocol/location-buffs.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import { decideLocationMovement } from '../location-movement-policy.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const isConfiguredPlayer = (addressee: string | null): boolean =>
  addressee?.toLowerCase() === `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

const asLocationMeaning = (data: MessageEventEnvelope): LocationBuffMeaningState | undefined =>
  data.transformedEvent.meaning?.state as LocationBuffMeaningState | undefined;

export function createHandleLocationBuffsHandler({
  buffsRepository,
  scheduler,
  logger,
}: {
  buffsRepository: BuffsRepository;
  scheduler: MessageScheduler;
  logger?: LoggerInstance;
}): MessageHandler {
  return {
    name: 'handle-location-buffs',
    async handle(data): Promise<MessageHandlerResult> {
      const { messageType, addressee } = data.transformedEvent;
      if (!isConfiguredPlayer(addressee)) return data;

      if (messageType === BotsMessageType.PUSHED_TO_SHORE) {
        buffsRepository.endLocation(data.occuredAt);
        logger?.info('Ended location buffs after boat reached shore');
        return data;
      }

      const meaning = asLocationMeaning(data);
      if (!meaning) return data;

      if (messageType === BotsMessageType.REPOSITION) {
        buffsRepository.confirmArrival(meaning.spotName, meaning.buffs, data.occuredAt);
        logger?.info('Confirmed location buffs', { spotName: meaning.spotName, buffs: meaning.buffs });
        return data;
      }

      if (messageType === BotsMessageType.INTELLIGENCE_RESULT) {
        const now = new Date();
        const locationState = buffsRepository.getLocationState(now);
        const decision = decideLocationMovement(locationState, meaning.buffs, now);

        if (decision.shouldMove) {
          // A scouted spot is available for relocation for only 3 minutes.
          scheduler.urgent.prependMessageToHead(socialCommands[SocialCommands.RELOCATE].text);
        }

        logger?.info('Evaluated scouted location', { spotName: meaning.spotName, ...decision });
      }

      return data;
    },
  };
}
