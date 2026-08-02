import type { StatesRepository } from '../../../../infra/db/index.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';
import { STATE_WRITERS } from './state-writers/index.js';

type CreateSaveStateHandlerOptions = {
  statesRepository: StatesRepository;
};

const HANDLER_NAME = 'save-state';

export function createSaveStateHandler({
  statesRepository,
}: CreateSaveStateHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { meaning } = data.transformedEvent;

      if (meaning) {
        for (const writer of STATE_WRITERS) {
          const handled = await writer.write({ data, statesRepository });

          if (handled) {
            break;
          }
        }
      }

      return data;
    },
  };
}
