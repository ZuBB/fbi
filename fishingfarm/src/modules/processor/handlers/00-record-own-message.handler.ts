import {
  ObservationsRepository,
  PlayersRepository,
  type AppDatabase,
} from '../../../infra/db/index.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from './_handler.interface.js';

type CreateRecordOwnMessageHandlerOptions = {
  db: AppDatabase;
  now?: () => Date;
};

const HANDLER_NAME = 'record-own-message';
const PLAYER_KIND = 'player';
const USERNAME_TAG = 'username';

const getAuthorLogin = (data: MessageEventEnvelope): string | null => {
  const username = data.originalEvent.tags[USERNAME_TAG];

  if (typeof username === 'string' && username.trim()) {
    return username;
  }

  return data.transformedEvent.author;
};

// Messages typed by our own accounts, by hand or by us, are kept so reply
// matching can tell when a reply might belong to a hand-typed command.
export function createRecordOwnMessageHandler({
  db,
  now = (): Date => new Date(),
}: CreateRecordOwnMessageHandlerOptions): MessageHandler {
  const players = new PlayersRepository(db);
  const observations = new ObservationsRepository(db);

  return {
    name: HANDLER_NAME,
    handle(data: MessageEventEnvelope): MessageHandlerResult {
      const player = players.findByLogin(getAuthorLogin(data));

      if (!player) {
        return data;
      }

      observations.record({
        messageId: data.messageId,
        playerId: player.id,
        kind: PLAYER_KIND,
        type: null,
        text: data.originalEvent.message,
        meaning: null,
        occurredAt: data.occuredAt,
        recordedAt: now().toISOString(),
      });

      return null;
    },
  };
}
