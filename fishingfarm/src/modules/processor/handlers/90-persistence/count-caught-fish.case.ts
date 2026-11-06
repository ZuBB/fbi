import type { FishCatchesRepository } from '../../../../infra/db/index.js';
import { isFishingBotName } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  TRASH_KIND,
  type CaughtFishMeaningState,
  type FishRarity,
} from '../../../../shared/protocol/fish.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';

type CountCaughtFishOptions = {
  fishCatches: FishCatchesRepository;
  findOwnPlayer: PlayerLookup;
};

const HANDLER_NAME = 'count-caught-fish';
const RARITY_BY_TYPE: Partial<Record<BotsMessageType, FishRarity>> = {
  [BotsMessageType.CAUGHT_FISH_REGULAR]: 'regular',
  [BotsMessageType.CAUGHT_FISH_RARE]: 'rare',
  [BotsMessageType.CAUGHT_FISH_EPIC]: 'epic',
  [BotsMessageType.CAUGHT_FISH_LEGENDARY]: 'legendary',
};

// Trash messages carry no meaning; only the count matters.
const recordTrash = (
  { fishCatches, findOwnPlayer }: CountCaughtFishOptions,
  data: MessageEventEnvelope,
): void => {
  const playerId = findOwnPlayer(data.transformedEvent.addressee);

  if (!playerId) {
    return;
  }

  fishCatches.recordCatch({
    emoji: null,
    name: TRASH_KIND,
    messageId: data.messageId,
    playerId,
    rarity: null,
    fur: null,
    xp: null,
    occurredAt: data.occuredAt,
  });
};

const recordFish = (
  { fishCatches, findOwnPlayer }: CountCaughtFishOptions,
  data: MessageEventEnvelope,
): void => {
  const { addressee, meaning, messageType } = data.transformedEvent;

  if (!messageType || !meaning) {
    return;
  }

  const rarity = RARITY_BY_TYPE[messageType];
  const isNewKind = messageType === BotsMessageType.NEW_SPECIES_CAUGHT;
  const state = meaning.state as Partial<CaughtFishMeaningState>;

  if ((!rarity && !isNewKind) || typeof state.fishName !== 'string') {
    return;
  }

  const playerId = findOwnPlayer(addressee);

  if (!playerId) {
    return;
  }

  const kind = { emoji: state.fishEmoji ?? null, name: state.fishName };

  if (rarity) {
    fishCatches.recordCatch({
      ...kind,
      messageId: data.messageId,
      playerId,
      rarity,
      fur: state.fur ?? null,
      xp: state.xp ?? null,
      occurredAt: data.occuredAt,
    });
  } else {
    fishCatches.recordNewKind(playerId, kind, data.occuredAt);
  }
};

// Counts our players' catches per kind. `НОВИЙ ВИД` follows the catch message
// and only makes sure the kind has a row. Trash counts under its own kind;
// gull steals change nothing.
export const createCountCaughtFishCase = (
  options: CountCaughtFishOptions,
): MessageHandler => ({
  name: HANDLER_NAME,
  handle(data): MessageHandlerResult {
    const { author, messageType } = data.transformedEvent;

    if (!isFishingBotName(author)) {
      return data;
    }

    if (messageType === BotsMessageType.CAUGHT_TRASH) {
      recordTrash(options, data);
    } else {
      recordFish(options, data);
    }

    return data;
  },
});
