import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const CONTROL_MESSAGE_SCHEDULER_VALUE = 'control-message-scheduler';
const MAINTENANCE_VALUE = 'maintenance';

type CreateControlMessageSchedulerHandlerOptions = {
  logger?: Logger;
  scheduler: MessageScheduler;
};

export function createControlMessageSchedulerHandler(
  params: CreateControlMessageSchedulerHandlerOptions,
): MessageHandler {
  const { scheduler } = params;

  return {
    name: CONTROL_MESSAGE_SCHEDULER_VALUE,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const messageType = data.transformedEvent.messageType;

      if (messageType === BotsMessageType.APP_RESTARTING) {
        scheduler.pause(MAINTENANCE_VALUE);
      } else if (messageType === BotsMessageType.APP_RESTARTED) {
        await scheduler.resume(MAINTENANCE_VALUE);
      }

      return data;
    },
  };
}
