import type { AppDatabase } from '../../../infra/db/index.js';
import type { Logger } from '../../../shared/services/logger.js';
import { createPersistenceCases } from './90-persistence/index.js';
import type { MessageHandler } from './_handler.interface.js';

type CreatePersistMessageHandlerOptions = {
  db: AppDatabase;
  logger?: Logger;
  now?: () => Date;
};

const HANDLER_NAME = 'persist';

export function createPersistMessageHandler({
  db,
  logger,
  now,
}: CreatePersistMessageHandlerOptions): MessageHandler {
  const cases = createPersistenceCases({ db, logger, now });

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
