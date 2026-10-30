import type { GoodsRepository } from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { InventoryState } from '../08-meaning-extractors/inventory-meaning.extractor.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const ADDRESSEE_PREFIX = '@';

type CreateSaveInventoryGoodsHandlerOptions = {
  goodsRepository: GoodsRepository;
  logger?: Logger;
};

const HANDLER_NAME = 'save-inventory-goods';

const isInventoryState = (
  value: Record<string, unknown>,
): value is InventoryState => {
  return Array.isArray(value.items) && Array.isArray(value.malformedSegments);
};

const stripAddresseePrefix = (addressee: string): string => {
  return addressee.startsWith(ADDRESSEE_PREFIX)
    ? addressee.slice(1)
    : addressee;
};

type InventorySnapshot = {
  items: InventoryState['items'];
  malformedSegments: InventoryState['malformedSegments'];
  ownedBy: string;
};

const parseInventorySnapshot = (
  data: MessageEventEnvelope,
  logger?: Logger,
): InventorySnapshot | null => {
  const { addressee, meaning } = data.transformedEvent;
  if (!addressee) {
    logger?.warn('Skipped inventory goods snapshot without addressee', {
      reason: 'missing_addressee',
    });
    return null;
  }
  if (!meaning || !isInventoryState(meaning.state)) {
    logger?.warn(
      'Skipped inventory goods snapshot with unexpected state shape',
      { reason: 'unexpected_state', addressee },
    );
    return null;
  }
  return {
    items: meaning.state.items,
    malformedSegments: meaning.state.malformedSegments,
    ownedBy: stripAddresseePrefix(addressee),
  };
};

const toGoodsSnapshotItems = (
  items: InventoryState['items'],
): { internal_name: string; quantity: number; price: null }[] =>
  items.map((item) => ({
    internal_name: item.internalName,
    quantity: item.quantity,
    price: null,
  }));

export function createSaveInventoryGoodsHandler({
  goodsRepository,
  logger,
}: CreateSaveInventoryGoodsHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { addressee, meaning } = data.transformedEvent;

      if (meaning?.objectType !== BotsMessageType.INVENTORY) {
        return data;
      }

      const snapshot = parseInventorySnapshot(data, logger);
      if (!snapshot) return data;
      const { items, malformedSegments, ownedBy } = snapshot;

      if (items.length === 0 && malformedSegments.length === 0) {
        goodsRepository.clearGoods(ownedBy);
        return data;
      }

      if (malformedSegments.length > 0) {
        logger?.warn('Skipped malformed inventory goods segments', {
          addressee,
          malformedSegmentCount: malformedSegments.length,
        });
      }

      if (items.length === 0) {
        logger?.warn('Skipped inventory goods snapshot with no parsed items', {
          addressee,
          malformedSegmentCount: malformedSegments.length,
        });
        return data;
      }

      await goodsRepository.saveGoodsSnapshot({
        ownedBy,
        observedAt: data.occuredAt,
        items: toGoodsSnapshotItems(items),
      });

      return data;
    },
  };
}
