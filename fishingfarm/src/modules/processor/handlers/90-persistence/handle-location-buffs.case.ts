import type { BuffsRepository } from '../../../../infra/db/index.js';
import { runtimeConfig } from '../../../../shared/config/runtime.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { LocationBuffMeaningState } from '../../../../shared/protocol/location-buffs.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const PERSIST_LOCATION_BUFFS_VALUE = 'persist-location-buffs';

const isConfiguredPlayer = (addressee: string | null): boolean =>
  addressee?.toLowerCase() ===
  `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

const asLocationMeaning = (
  data: MessageEventEnvelope,
): LocationBuffMeaningState | undefined =>
  data.transformedEvent.meaning?.state as LocationBuffMeaningState | undefined;

export function createHandleLocationBuffsPersistenceCase({
  buffsRepository,
  logger,
}: {
  buffsRepository: BuffsRepository;
  logger?: Logger;
}): MessageHandler {
  return {
    name: PERSIST_LOCATION_BUFFS_VALUE,
    handle(data): MessageHandlerResult {
      const { messageType, addressee } = data.transformedEvent;
      if (!isConfiguredPlayer(addressee)) return data;

      if (
        messageType === BotsMessageType.END_FISHING ||
        messageType === BotsMessageType.RETURN_FROM_FISHING
      ) {
        buffsRepository.endLocation(data.occuredAt);
        logger?.info('Ended location buffs after fishing ended');
        return data;
      }

      const meaning = asLocationMeaning(data);
      if (!meaning) return data;

      if (messageType === BotsMessageType.REPOSITION) {
        buffsRepository.confirmArrival(
          meaning.spotName,
          meaning.buffs,
          data.occuredAt,
        );
        logger?.info('Confirmed location buffs', {
          spotName: meaning.spotName,
          buffs: meaning.buffs,
        });
      } else if (messageType === BotsMessageType.INTELLIGENCE_RESULT) {
        buffsRepository.recordScoutCandidate(
          meaning.spotName,
          meaning.buffs,
          data.occuredAt,
        );
        logger?.info(
          `Recorded scouted location candidate: ${meaning.spotName}`,
        );
      }

      return data;
    },
  };
}
