import type { GoodsRepository } from '../../../infra/db/index.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope, StateMeaning } from '../../../shared/protocol/chat.js';
import { isFishingBotName } from '../../../shared/constants/chat.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';
import { extractInventoryMeaning } from './08-meaning-extractors/inventory-meaning.extractor.js';
import { extractMarketMeaning } from './08-meaning-extractors/market-meaning.extractor.js';
import { extractWeatherMeaning } from './08-meaning-extractors/weather-meaning.extractor.js';
import { extractLocationBuffMeaning } from './08-meaning-extractors/location-buff-meaning.extractor.js';
import { extractBuffsSummaryMeaning } from './08-meaning-extractors/buffs-summary-meaning.extractor.js';
import { extractTwoDayEventMeaning } from './08-meaning-extractors/two-day-event-meaning.extractor.js';
import { extractProfileMeaning } from './08-meaning-extractors/profile-meaning.extractor.js';
import { extractBoatMeaning } from './08-meaning-extractors/boat-meaning.extractor.js';
import { extractCookedBuffMeaning } from './08-meaning-extractors/cooked-buff-meaning.extractor.js';
import { extractEquipmentBoughtMeaning } from './08-meaning-extractors/equipment-bought-meaning.extractor.js';
import {
  createGoodsCandidateKey,
  type GoodsCatalogEntry,
  type UnknownGoodsCatalogCandidate,
} from './08-meaning-extractors/goods-catalog-resolver.js';

const HANDLER_NAME = 'extract-message-meaning';
const DEFAULT_GOODS_CATALOG_CACHE_TTL_MS = 30_000;

type CreateExtractMessageMeaningHandlerOptions = {
  goodsRepository: GoodsRepository;
  goodsCatalogCacheTtlMs?: number;
  logger?: LoggerInstance;
};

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

const toGoodsCatalogEntry = (row: {
  internal_name: string;
  icon: string | null;
  external_name: string | null;
}): GoodsCatalogEntry => ({
  internalName: row.internal_name,
  icon: row.icon,
  externalName: row.external_name,
});

export function createExtractMessageMeaningHandler({
  goodsRepository,
  goodsCatalogCacheTtlMs = DEFAULT_GOODS_CATALOG_CACHE_TTL_MS,
  logger,
}: CreateExtractMessageMeaningHandlerOptions): MessageHandler {
  let cachedGoodsCatalog: GoodsCatalogEntry[] | null = null;
  let cachedGoodsCatalogAt = 0;

  const getGoodsCatalog = async (): Promise<GoodsCatalogEntry[]> => {
    const now = Date.now();

    if (
      cachedGoodsCatalog &&
      now - cachedGoodsCatalogAt <= goodsCatalogCacheTtlMs
    ) {
      return cachedGoodsCatalog;
    }

    cachedGoodsCatalog = (await goodsRepository.findGoodsCatalog()).map(
      toGoodsCatalogEntry,
    );
    cachedGoodsCatalogAt = now;

    return cachedGoodsCatalog;
  };

  const recordUnknownGoods = async (
    messageType: BotsMessageType,
    observedAt: string,
    messageId: string,
    candidates: UnknownGoodsCatalogCandidate[],
  ): Promise<void> => {
    if (candidates.length === 0) {
      return;
    }

    await goodsRepository.recordGoodsCatalogCandidates(
      candidates.map((candidate): { candidate_key: string; icon: string | null; external_name: string | null; raw_segment: string; message_type: BotsMessageType; first_seen_at: string; first_seen_in: string; last_seen_at: string; } => ({
        candidate_key: createGoodsCandidateKey(messageType, candidate),
        icon: candidate.icon,
        external_name: candidate.externalName,
        raw_segment: candidate.rawSegment,
        message_type: messageType,
        first_seen_at: observedAt,
        first_seen_in: messageId,
        last_seen_at: observedAt,
      })),
    );

    logger?.warn('Recorded unknown goods catalog candidates', {
      messageType,
      candidates,
    });
  };

  return {
    name: HANDLER_NAME,
    // oxlint-disable-next-line complexity
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const {
        occuredAt,
        transformedEvent: { message, messageType, author },
      } = data;

      if (!isFishingBotName(author)) return data;

      switch (messageType) {
        case BotsMessageType.BUFFS_SUMMARY:
          return appendMeaning(data, extractBuffsSummaryMeaning(message, occuredAt));
        case BotsMessageType.TWO_DAY_EVENT:
          return appendMeaning(data, extractTwoDayEventMeaning(message, occuredAt));
        case BotsMessageType.PROFILE:
          return appendMeaning(data, extractProfileMeaning(message));
        case BotsMessageType.EQUIPMENT_BOUGHT:
          return appendMeaning(data, extractEquipmentBoughtMeaning(message, occuredAt));
        case BotsMessageType.BOAT_DETAILS:
          return appendMeaning(data, extractBoatMeaning(message, occuredAt));
        case BotsMessageType.MEAL_COOKED:
        case BotsMessageType.COOK_POTION:
        case BotsMessageType.GREEN_SALAD_PREPARED:
        case BotsMessageType.SPICY_SNACK_PREPARED:
          return appendMeaning(data, extractCookedBuffMeaning(message, occuredAt));
        case BotsMessageType.INTELLIGENCE_RESULT:
          return appendMeaning(data, extractLocationBuffMeaning(message, messageType));
        case BotsMessageType.REPOSITION:
          return appendMeaning(data, extractLocationBuffMeaning(message, messageType));
        case BotsMessageType.WEATHER:
          return appendMeaning(data, extractWeatherMeaning(message));
        case BotsMessageType.INVENTORY: {
          const candidates: UnknownGoodsCatalogCandidate[] = [];
          const meaning = extractInventoryMeaning(message, {
            goodsCatalog: await getGoodsCatalog(),
            onUnknownGoods: (candidate): number => candidates.push(candidate),
          });
          await recordUnknownGoods(messageType, occuredAt, data.messageId, candidates);

          return appendMeaning(data, meaning);
        }
        case BotsMessageType.GOODS_AVAILABILITY: {
          const candidates: UnknownGoodsCatalogCandidate[] = [];
          const meaning = extractMarketMeaning(message, {
            goodsCatalog: await getGoodsCatalog(),
            onUnknownGoods: (candidate): number => candidates.push(candidate),
          });
          await recordUnknownGoods(messageType, occuredAt, data.messageId, candidates);

          return appendMeaning(data, meaning);
        }
        default:
          return data;
      }
    },
  };
}
