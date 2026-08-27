import type {
  BuffsRepository,
  StatesRepository,
} from '../../../../infra/db/index.js';
import { runtimeConfig } from '../../../../shared/config/runtime.js';
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../../../shared/constants/time.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  LOCATION_SCOUT_CANDIDATE_STATE,
  SCOUT_CANDIDATE_TTL_MINUTES,
  type LocationBuffMeaningState,
} from '../../../../shared/protocol/location-buffs.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const PERSIST_LOCATION_BUFFS_VALUE = 'persist-location-buffs';

const SCOUT_CANDIDATE_TTL_MS =
  SCOUT_CANDIDATE_TTL_MINUTES * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND;

const isConfiguredPlayer = (addressee: string | null): boolean =>
  addressee?.toLowerCase() ===
  `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

const asLocationMeaning = (
  data: MessageEventEnvelope,
): LocationBuffMeaningState | undefined =>
  data.transformedEvent.meaning?.state as LocationBuffMeaningState | undefined;

const persistScoutCandidate = async (
  data: MessageEventEnvelope,
  meaning: LocationBuffMeaningState,
  addressee: string,
  statesRepository: StatesRepository,
): Promise<string> => {
  const validTill = new Date(
    Date.parse(data.occuredAt) + SCOUT_CANDIDATE_TTL_MS,
  ).toISOString();
  await statesRepository.upsertPlayerState({
    changedAt: data.occuredAt,
    objectType: LOCATION_SCOUT_CANDIDATE_STATE,
    player: addressee,
    validTill,
    state: JSON.stringify({
      ...meaning,
      handledAt: null,
      observedAt: data.occuredAt,
      relocationQueuedAt: null,
    }),
  });
  return validTill;
};

export function createHandleLocationBuffsPersistenceCase({
  buffsRepository,
  logger,
  statesRepository,
}: {
  buffsRepository: BuffsRepository;
  logger?: Logger;
  statesRepository: StatesRepository;
}): MessageHandler {
  return {
    name: PERSIST_LOCATION_BUFFS_VALUE,
    async handle(data): Promise<MessageHandlerResult> {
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
        const validTill = await persistScoutCandidate(
          data,
          meaning,
          addressee!,
          statesRepository,
        );
        logger?.info('Persisted scouted location candidate', {
          spotName: meaning.spotName,
          validTill,
        });
      }

      return data;
    },
  };
}
