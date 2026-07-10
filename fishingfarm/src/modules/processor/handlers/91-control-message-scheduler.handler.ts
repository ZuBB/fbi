import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

export function createControlMessageSchedulerHandler({
  logger,
  scheduler,
}: {
  logger?: LoggerInstance;
  scheduler: MessageScheduler;
}): MessageHandler {
  return {
    name: 'control-message-scheduler',
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const messageType = data.transformedEvent.messageType;

      if (messageType === BotsMessageType.APP_RESTARTING) {
        scheduler.pause('maintenance');
        logger?.info('Paused message scheduler for bot maintenance');
      } else if (messageType === BotsMessageType.APP_RESTARTED) {
        await scheduler.resume('maintenance');
        logger?.info('Resumed message scheduler after bot maintenance');
      }

      return data;
    },
  };
}
