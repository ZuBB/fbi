import { isFishingBotName } from '../../../../shared/constants/chat.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  SEA_BOSS_MESSAGE_TYPES,
  type SeaBossRecorder,
} from '../../../sea-bosses/sea-boss-recorder.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const HANDLER_NAME = 'record-sea-boss';

// Sea boss announcements, hits and ends, for every player.
export function createRecordSeaBossCase(
  recorder: SeaBossRecorder,
): MessageHandler {
  return {
    name: HANDLER_NAME,
    handle(data: MessageEventEnvelope): MessageHandlerResult {
      const { addressee, author, meaning, message, messageType } =
        data.transformedEvent;
      if (!messageType || !SEA_BOSS_MESSAGE_TYPES.has(messageType)) {
        return data;
      }
      if (!isFishingBotName(author)) return data;

      recorder.record({
        messageId: data.messageId,
        messageType,
        text: message,
        state: meaning?.state ?? null,
        addressee,
        occurredAt: data.occuredAt,
      });
      return data;
    },
  };
}
