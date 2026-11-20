import type {
  ObservationsRepository,
  PlayersRepository,
} from '../../../../infra/db/index.js';
import { isFishingBotName } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const HANDLER_NAME = 'record-observation';
const GAME_KIND = 'game';
// Channel broadcasts that name players only in passing, such as a beaten
// boss's top attackers or a cup's winners. They belong to nobody, even when no
// one named plays.
const CHANNEL_BROADCASTS = new Set<string>([
  BotsMessageType.SEA_MONSTER_DEFEATED,
  BotsMessageType.DAILY_CUP_RESULTS,
  BotsMessageType.WEEKLY_CUP_RESULTS,
]);

// Runs after every other persistence case so a recorded observation implies
// that the facts it carries are already stored.
export const createRecordObservationCase = ({
  now,
  observations,
  players,
}: {
  now: () => Date;
  observations: ObservationsRepository;
  players: PlayersRepository;
}): MessageHandler => ({
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const { addressee, author, meaning, message, messageType } =
      data.transformedEvent;

    if (!isFishingBotName(author) || !messageType) {
      return data;
    }

    const broadcast = CHANNEL_BROADCASTS.has(messageType);
    const player = broadcast ? null : players.findByLogin(addressee);

    if (addressee && !broadcast && !player) {
      return data;
    }

    observations.record({
      messageId: data.messageId,
      playerId: player?.id ?? null,
      kind: GAME_KIND,
      type: messageType,
      text: message,
      meaning: meaning?.state ?? null,
      occurredAt: data.occuredAt,
      recordedAt: now().toISOString(),
    });

    return data;
  },
});
