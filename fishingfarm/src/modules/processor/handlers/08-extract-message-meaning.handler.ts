import type { GoodsRepository } from '../../../infra/db/index.js';
import { isFishingBotName } from '../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type {
  MessageEventEnvelope,
  StateMeaning,
} from '../../../shared/protocol/chat.js';
import type { Logger } from '../../../shared/services/logger.js';
import { extractAquariumMeaning } from './08-meaning-extractors/aquarium-meaning.extractor.js';
import { extractAquariumPartMeaning } from './08-meaning-extractors/aquarium-part-meaning.extractor.js';
import { extractBoatMeaning } from './08-meaning-extractors/boat-meaning.extractor.js';
import { extractBuffsSummaryMeaning } from './08-meaning-extractors/buffs-summary-meaning.extractor.js';
import { extractCaughtFishMeaning } from './08-meaning-extractors/caught-fish-meaning.extractor.js';
import { extractCookedBuffMeaning } from './08-meaning-extractors/cooked-buff-meaning.extractor.js';
import { extractDailyQuestOffersMeaning } from './08-meaning-extractors/daily-quest-offers-meaning.extractor.js';
import { extractEquipmentBoughtMeaning } from './08-meaning-extractors/equipment-bought-meaning.extractor.js';
import {
  extractExpeditionLootMeaning,
  extractLevelGoodsMeaning,
} from './08-meaning-extractors/expedition-meaning.extractor.js';
import { extractFishingCooldownPenaltyMeaning } from './08-meaning-extractors/fishing-cooldown-penalty-meaning.extractor.js';
import { extractFishingMutePenaltyMeaning } from './08-meaning-extractors/fishing-mute-penalty-meaning.extractor.js';
import {
  createGoodsCandidateKey,
  type GoodsCatalogEntry,
  type UnknownGoodsCatalogCandidate,
} from './08-meaning-extractors/goods-catalog-resolver.js';
import { extractHaulMeaning } from './08-meaning-extractors/haul-meaning.extractor.js';
import { extractIntelligenceNotReadyMeaning } from './08-meaning-extractors/intelligence-not-ready-meaning.extractor.js';
import {
  extractInventoryMeaning,
  type ExtractInventoryMeaningOptions,
} from './08-meaning-extractors/inventory-meaning.extractor.js';
import { extractLocationBuffMeaning } from './08-meaning-extractors/location-buff-meaning.extractor.js';
import { extractMarketMeaning } from './08-meaning-extractors/market-meaning.extractor.js';
import { extractNewSpeciesMeaning } from './08-meaning-extractors/new-species-meaning.extractor.js';
import { extractProfileMeaning } from './08-meaning-extractors/profile-meaning.extractor.js';
import {
  extractSeaBossAppearedMeaning,
  extractSeaBossDefeatedMeaning,
  extractSeaBossFledMeaning,
  extractSeaBossHitMeaning,
} from './08-meaning-extractors/sea-boss-meaning.extractor.js';
import { extractTwoDayEventMeaning } from './08-meaning-extractors/two-day-event-meaning.extractor.js';
import { extractWeatherMeaning } from './08-meaning-extractors/weather-meaning.extractor.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from './_handler.interface.js';

type CreateExtractMessageMeaningHandlerOptions = {
  goodsRepository: GoodsRepository;
  goodsCatalogCacheTtlMs?: number;
  logger?: Logger;
};

type CatalogExtractor = (
  message: string,
  options: ExtractInventoryMeaningOptions,
) => StateMeaning | null;

const HANDLER_NAME = 'extract-message-meaning';
const DEFAULT_GOODS_CATALOG_CACHE_TTL_MS = 30_000;
// Messages that name goods, resolved against the goods catalog.
const CATALOG_EXTRACTORS: Partial<Record<BotsMessageType, CatalogExtractor>> = {
  [BotsMessageType.INVENTORY]: extractInventoryMeaning,
  [BotsMessageType.GOODS_AVAILABILITY]: extractMarketMeaning,
  [BotsMessageType.MINING_RETURNED]: extractHaulMeaning,
  [BotsMessageType.GATHERING_RETURNED]: extractHaulMeaning,
  [BotsMessageType.EXPEDITION_LOOT]: extractExpeditionLootMeaning,
  [BotsMessageType.LEVEL_GOODS]: extractLevelGoodsMeaning,
};

const appendMeaning = (
  data: MessageEventEnvelope,
  meaning: StateMeaning | null,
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

const createGoodsCatalogProvider = (
  repository: GoodsRepository,
  ttlMs: number,
): (() => Promise<GoodsCatalogEntry[]>) => {
  let cached: GoodsCatalogEntry[] | null = null;
  let cachedAt = 0;
  return async (): Promise<GoodsCatalogEntry[]> => {
    const now = Date.now();
    if (cached && now - cachedAt <= ttlMs) return cached;
    cached = (await repository.findGoodsCatalog()).map(toGoodsCatalogEntry);
    cachedAt = now;
    return cached;
  };
};

const createUnknownGoodsRecorder =
  (repository: GoodsRepository, logger?: Logger) =>
  async (
    messageType: BotsMessageType,
    observedAt: string,
    messageId: string,
    candidates: UnknownGoodsCatalogCandidate[],
  ): Promise<void> => {
    if (candidates.length === 0) return;
    await repository.recordGoodsCatalogCandidates(
      candidates.map((candidate) => ({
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

// Each branch is a flat message-type dispatch, not conditional business logic.
// eslint-disable-next-line complexity
const extractSimpleMeaning = (
  messageType: BotsMessageType,
  message: string,
  occuredAt: string,
): StateMeaning | null => {
  switch (messageType) {
    case BotsMessageType.CAUGHT_FISH_REGULAR:
    case BotsMessageType.CAUGHT_FISH_RARE:
    case BotsMessageType.CAUGHT_FISH_EPIC:
    case BotsMessageType.CAUGHT_FISH_LEGENDARY:
      return extractCaughtFishMeaning(message);
    case BotsMessageType.NEW_SPECIES_CAUGHT:
      return extractNewSpeciesMeaning(message);
    case BotsMessageType.AQUARIUM:
      return extractAquariumMeaning(message);
    case BotsMessageType.AQUARIUM_PART:
      return extractAquariumPartMeaning(message);
    case BotsMessageType.BUFFS_SUMMARY:
      return extractBuffsSummaryMeaning(message, occuredAt);
    case BotsMessageType.TWO_DAY_EVENT:
      return extractTwoDayEventMeaning(message, occuredAt);
    case BotsMessageType.PROFILE:
      return extractProfileMeaning(message);
    case BotsMessageType.EQUIPMENT_BOUGHT:
      return extractEquipmentBoughtMeaning(message, occuredAt);
    case BotsMessageType.BOAT_DETAILS:
      return extractBoatMeaning(message, occuredAt);
    case BotsMessageType.MEAL_COOKED:
    case BotsMessageType.POTION_COOKED:
      return extractCookedBuffMeaning(message, occuredAt);
    case BotsMessageType.INTELLIGENCE_RESULT:
    case BotsMessageType.REPOSITION:
      return extractLocationBuffMeaning(message, messageType);
    case BotsMessageType.INTELLIGENCE_NOT_READY:
      return extractIntelligenceNotReadyMeaning(message, occuredAt);
    case BotsMessageType.WEATHER:
      return extractWeatherMeaning(message);
    case BotsMessageType.DAILY_QUEST_OPTIONS:
      return extractDailyQuestOffersMeaning(message);
    case BotsMessageType.SEA_MONSTER:
      return extractSeaBossAppearedMeaning(message);
    case BotsMessageType.SEA_MONSTER_TOOK_HIT:
      return extractSeaBossHitMeaning(message);
    case BotsMessageType.SEA_MONSTER_DEFEATED:
      return extractSeaBossDefeatedMeaning(message);
    case BotsMessageType.SEA_MONSTER_FLED:
      return extractSeaBossFledMeaning(message);
    default:
      return null;
  }
};

export function createExtractMessageMeaningHandler({
  goodsRepository,
  goodsCatalogCacheTtlMs = DEFAULT_GOODS_CATALOG_CACHE_TTL_MS,
  logger,
}: CreateExtractMessageMeaningHandlerOptions): MessageHandler {
  const getGoodsCatalog = createGoodsCatalogProvider(
    goodsRepository,
    goodsCatalogCacheTtlMs,
  );
  const recordUnknownGoods = createUnknownGoodsRecorder(
    goodsRepository,
    logger,
  );
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { occuredAt, transformedEvent } = data;
      const { message, messageType, author } = transformedEvent;

      if (!isFishingBotName(author)) return data;
      if (!messageType) return data;
      if (messageType === BotsMessageType.FISHING_MUTE_PENALTY) {
        return appendMeaning(data, extractFishingMutePenaltyMeaning(message));
      }
      if (messageType === BotsMessageType.FISHING_COOLDOWN_PENALTY) {
        return appendMeaning(
          data,
          extractFishingCooldownPenaltyMeaning(message),
        );
      }

      const extractor = CATALOG_EXTRACTORS[messageType];

      if (extractor) {
        const candidates: UnknownGoodsCatalogCandidate[] = [];
        const meaning = extractor(message, {
          goodsCatalog: await getGoodsCatalog(),
          onUnknownGoods: (candidate): number => candidates.push(candidate),
        });
        await recordUnknownGoods(
          messageType,
          occuredAt,
          data.messageId,
          candidates,
        );
        return appendMeaning(data, meaning);
      }
      return appendMeaning(
        data,
        extractSimpleMeaning(messageType, message, occuredAt),
      );
    },
  };
}
