import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { LoggerInstance } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type { MessageHandler, MessageHandlerResult } from '../_handler.interface.js';

type CreateControlMessageSchedulerHandlerOptions = {
  logger?: LoggerInstance;
  scheduler: MessageScheduler;
};

export function createControlMessageSchedulerHandler(
  params: CreateControlMessageSchedulerHandlerOptions
): MessageHandler {
  const { scheduler } = params;

  return {
    name: 'control-message-scheduler',
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const messageType = data.transformedEvent.messageType;

      if (messageType === BotsMessageType.APP_RESTARTING) {
        scheduler.pause('maintenance');
      } else if (messageType === BotsMessageType.APP_RESTARTED) {
        await scheduler.resume('maintenance');
      }

      return data;
    },
  };
}
