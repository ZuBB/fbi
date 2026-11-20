import type { AppDatabase } from '../../../infra/db/index.js';
import type { Logger } from '../../../shared/services/logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import { createEnqueueingCases } from './91-enqueueing/index.js';
import type { MessageHandler } from './_handler.interface.js';
import type { PlayerLookup } from './_own-players.js';

const ENQUEUE_MESSAGE_EFFECTS_VALUE = 'enqueue-message-effects';

export function createEnqueueingHandler(options: {
  db: AppDatabase;
  findOwnPlayer: PlayerLookup;
  logger?: Logger;
  muteProbesEnabled?: boolean;
  scheduler: MessageScheduler;
}): MessageHandler {
  const cases = createEnqueueingCases(options);

  return {
    name: ENQUEUE_MESSAGE_EFFECTS_VALUE,
    async handle(data) {
      for (const handler of cases) {
        await handler.handle(data);
      }

      return data;
    },
  };
}
