import type { GoodsRepository } from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { LoggerInstance } from '../../../../shared/services/logger.js';
import type { InventoryState } from '../08-meaning-extractors/inventory-meaning.extractor.js';
import type { MessageHandler, MessageHandlerResult } from '../_handler.interface.js';

type CreateSaveInventoryGoodsHandlerOptions = {
  goodsRepository: GoodsRepository;
  logger?: LoggerInstance;
};

const HANDLER_NAME = 'save-inventory-goods';

const isInventoryState = (value: Record<string, unknown>): value is InventoryState => {
  return Array.isArray(value.items) && Array.isArray(value.malformedSegments);
};

const stripAddresseePrefix = (addressee: string): string => {
  return addressee.startsWith('@') ? addressee.slice(1) : addressee;
};

export function createSaveInventoryGoodsHandler({
  goodsRepository,
  logger,
}: CreateSaveInventoryGoodsHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { addressee, message, meaning } = data.transformedEvent;

      if (meaning?.objectType !== BotsMessageType.INVENTORY) {
        return data;
      }

      if (!addressee) {
        logger?.warn('Skipped inventory goods snapshot without addressee', {
          message,
        });
        return data;
      }

      const ownedBy = stripAddresseePrefix(addressee);

      if (!isInventoryState(meaning.state)) {
        logger?.warn('Skipped inventory goods snapshot with unexpected state shape', {
          addressee,
          message,
          state: meaning.state,
        });
        return data;
      }

      const { items, malformedSegments } = meaning.state;

      if (malformedSegments.length > 0) {
        logger?.warn('Skipped malformed inventory goods segments', {
          addressee,
          message,
          malformedSegments,
        });
      }

      if (items.length === 0) {
        logger?.warn('Skipped inventory goods snapshot with no parsed items', {
          addressee,
          message,
          malformedSegments,
        });
        return data;
      }

      await goodsRepository.saveGoodsSnapshot({
        ownedBy,
        observedAt: data.occuredAt,
        items: items.map((item): { internal_name: string; quantity: number; price: null; } => ({
          internal_name: item.internalName,
          quantity: item.quantity,
          price: null,
        })),
      });

      return data;
    },
  };
}
