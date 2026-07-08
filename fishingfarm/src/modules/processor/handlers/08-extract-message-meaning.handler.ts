import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope, StateMeaning } from '../../../shared/protocol/chat.js';
import { HOMKAS_FISHING_BOT_AUTHOR } from '../../../shared/constants/chat.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';
import { extractInventoryMeaning } from './08-meaning-extractors/inventory-meaning.extractor.js';
import { extractMarketMeaning } from './08-meaning-extractors/market-meaning.extractor.js';
import { extractWeatherMeaning } from './08-meaning-extractors/weather-meaning.extractor.js';

const HANDLER_NAME = 'extract-message-meaning';

const appendMeaning = (
  data: MessageEventEnvelope,
  meaning: StateMeaning | null
): MessageHandlerResult => {
  if (!meaning) return data;

  return {
    ...data,
    transformedEvent: {
      ...data.transformedEvent,
      meaning,
    },
  };
};

export const extractMessageMeaningHandler: MessageHandler = {
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const { transformedEvent: { message, messageType, author } } = data;

    if (author !== HOMKAS_FISHING_BOT_AUTHOR) return data;

    switch (messageType) {
      case BotsMessageType.WEATHER:
        return appendMeaning(data, extractWeatherMeaning(message));
      case BotsMessageType.INVENTORY:
        return appendMeaning(data, extractInventoryMeaning(message));
      case BotsMessageType.GOODS_AVAILABILITY:
        return appendMeaning(data, extractMarketMeaning(message));
      default:
        return data;
    }
  },
};
