import type { GoodsRepository } from '../../../../infra/db/index.js';
import { runtimeConfig } from '../../../../shared/config/runtime.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { LoggerInstance } from '../../../../shared/services/logger.js';
import type { MarketGoodsAvailabilityState } from '../08-meaning-extractors/market-meaning.extractor.js';
import type { MessageHandler, MessageHandlerResult } from '../_handler.interface.js';

type CreateSaveMarketGoodsHandlerOptions = {
  goodsRepository: GoodsRepository;
  logger?: LoggerInstance;
};

const HANDLER_NAME = 'save-market-goods';
const MARKET_OWNER = runtimeConfig.chatter.channelUsername;

const isMarketGoodsAvailabilityState = (
  value: Record<string, unknown>,
): value is MarketGoodsAvailabilityState => {
  return Array.isArray(value.items) && Array.isArray(value.malformedSegments);
};

export function createSaveMarketGoodsHandler({
  goodsRepository,
  logger,
}: CreateSaveMarketGoodsHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { meaning } = data.transformedEvent;

      if (meaning?.objectType !== BotsMessageType.GOODS_AVAILABILITY) {
        return data;
      }

      if (!isMarketGoodsAvailabilityState(meaning.state)) {
        logger?.warn({
          event: 'market.snapshot_skipped', reason: 'unexpected_state',
        }, 'Skipped market goods snapshot with unexpected state shape');
        return data;
      }

      const { items, malformedSegments } = meaning.state;

      if (malformedSegments.length > 0) {
        logger?.warn({
          event: 'market.segments_skipped',
          malformedSegmentCount: malformedSegments.length,
        }, 'Skipped malformed market goods segments');
      }

      if (items.length === 0) {
        logger?.warn({
          event: 'market.snapshot_skipped', reason: 'no_items',
          malformedSegmentCount: malformedSegments.length,
        }, 'Skipped market goods snapshot with no parsed items');
        return data;
      }

      await goodsRepository.saveMarketSnapshot({
        ownedBy: MARKET_OWNER,
        observedAt: data.occuredAt,
        items: items.map((item) => ({
          internal_name: item.internalName,
          quantity: item.quantity,
          price: item.price,
        })),
      });

      return data;
    },
  };
}
