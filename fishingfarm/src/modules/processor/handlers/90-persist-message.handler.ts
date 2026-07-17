import type { AppDatabase } from '../../../infra/db/index.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { MessageHandler } from './_handler.interface.js';
import { createPersistenceCases } from './90-persistence/index.js';

type CreatePersistMessageHandlerOptions = {
  db: AppDatabase;
  logger?: LoggerInstance;
};

const HANDLER_NAME = 'persist';

export function createPersistMessageHandler({
  db,
  logger,
}: CreatePersistMessageHandlerOptions): MessageHandler {
  const cases = createPersistenceCases({ db, logger });

  return {
    name: HANDLER_NAME,
    async handle(data) {
      for (const handler of cases) {
        await handler.handle(data);
      }

      return data;
    },
  };
}
