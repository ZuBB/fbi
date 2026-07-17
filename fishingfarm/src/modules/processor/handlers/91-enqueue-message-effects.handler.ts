import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import type { MessageHandler } from './_handler.interface.js';
import { createEnqueueingCases } from './91-enqueueing/index.js';

export function createEnqueueingHandler(options: {
  logger?: LoggerInstance;
  scheduler: MessageScheduler;
}): MessageHandler {
  const cases = createEnqueueingCases(options);

  return {
    name: 'enqueue-message-effects',
    async handle(data) {
      for (const handler of cases) {
        await handler.handle(data);
      }

      return data;
    },
  };
}
