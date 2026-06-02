import type { Queue } from 'bullmq';

import { HOMKAS_FISHING_BOT_AUTHOR } from '../../../shared/config/chat.js';
import { createLogger } from '../../../shared/logging/logger.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type {
  MessageEventEnvelope,
  MessageJobData,
} from '../../../shared/protocol/chat.js';

type Logger = ReturnType<typeof createLogger>;

type CreateDecipherMessageTypeWorkerHandlerOptions = {
  logger: Logger;
  validateAddresseeQueue: Queue<MessageJobData, unknown, string>;
};

const WORKER_NAME = 'message-type';
const MESSAGE_TYPE_MAPPER = {
  '🏪':  BotsMessageType.GOODS_AVAILABILITY,
  '🌍':  BotsMessageType.WEEKLY_QUEST_INFO,
  '🌤️':  BotsMessageType.WEATHER,
  '🚔🐟': BotsMessageType.FISHING_POLICE,
  '🎣💀': BotsMessageType.TEMPORARY_BAN,
  '🎣':  BotsMessageType.CAUGHT_FISH,
  '🗺️':  BotsMessageType.INTELLIGENCE_RESULT,
  '💰':  BotsMessageType.SOLD_GOODS,
  '✨':  BotsMessageType.BUFFS_SUMMARY,
  '🎒':  BotsMessageType.INVENTORY,
  '⚓':  BotsMessageType.REPOSITION,
  '⛏️':  BotsMessageType.MINING,
  '🌿':  BotsMessageType.GATHERING,
  '🌾✅':  BotsMessageType.HARVESTING,
  '📢':  BotsMessageType.ANNOUNCEMENT,
};

const MESSAGE_TYPE_MARKERS = Object.keys(MESSAGE_TYPE_MAPPER);

const decipherBotsMessageType = (
  message: string,
  originalMessageType: string | null,
): BotsMessageType | string | undefined => {
  if (originalMessageType) {
    const key = originalMessageType as keyof typeof MESSAGE_TYPE_MAPPER;

    if (MESSAGE_TYPE_MAPPER[key]) {
      return MESSAGE_TYPE_MAPPER[key];
    }
  }

  for (const marker of MESSAGE_TYPE_MARKERS) {
    if (message.startsWith(marker)) {
      return MESSAGE_TYPE_MAPPER[marker as keyof typeof MESSAGE_TYPE_MAPPER];
    }
  }

  if (originalMessageType) {
    return BotsMessageType.UNKNOWN_TYPE;
  }

  return BotsMessageType.MISSING_TYPE;
};

export function createDecipherMessageTypeWorkerHandler({
  logger,
  validateAddresseeQueue,
}: CreateDecipherMessageTypeWorkerHandlerOptions) {
  return async (job: { data: MessageJobData }) => {
    const { originalEvent } = job.data.event;
    const transformedEvent = { ...job.data.event.transformedEvent };

    if (originalEvent.author === HOMKAS_FISHING_BOT_AUTHOR) {
      const { message, messageType } = originalEvent;
      const newMessageType = decipherBotsMessageType(message, messageType);

      if (newMessageType) {
        transformedEvent.messageType = newMessageType;
      }
    }

    const event: MessageEventEnvelope = {
      ...job.data.event,
      transformedEvent,
      serviceFields: {
        ...job.data.event.serviceFields,
        processedAt: new Date().toISOString(),
        worker: WORKER_NAME,
      },
    };

    await validateAddresseeQueue.add('validate-message-addressee', { event });
  };
}
