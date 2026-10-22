import type { BuffsRepository } from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { LocationBuffMeaningState } from '../../../../shared/protocol/location-buffs.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';

const PERSIST_LOCATION_BUFFS_VALUE = 'persist-location-buffs';

const asLocationMeaning = (
  data: MessageEventEnvelope,
): LocationBuffMeaningState | undefined =>
  data.transformedEvent.meaning?.state as LocationBuffMeaningState | undefined;

export function createHandleLocationBuffsPersistenceCase({
  buffsRepository,
  findOwnPlayer,
  logger,
}: {
  buffsRepository: BuffsRepository;
  findOwnPlayer: PlayerLookup;
  logger?: Logger;
}): MessageHandler {
  return {
    name: PERSIST_LOCATION_BUFFS_VALUE,
    handle(data): MessageHandlerResult {
      const { messageType, addressee } = data.transformedEvent;
      const playerId = findOwnPlayer(addressee);
      if (!playerId) return data;

      if (
        messageType === BotsMessageType.END_FISHING ||
        messageType === BotsMessageType.RETURN_FROM_FISHING
      ) {
        buffsRepository.endLocation(playerId, data.occuredAt);
        logger?.info('Ended location buffs after fishing ended');
        return data;
      }

      const meaning = asLocationMeaning(data);
      if (!meaning) return data;

      if (messageType === BotsMessageType.REPOSITION) {
        buffsRepository.confirmArrival(
          playerId,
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
          playerId,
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
