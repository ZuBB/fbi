import { runtimeConfig } from '../../../../shared/config/runtime.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageHandler, MessageHandlerResult } from '../_handler.interface.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import { commands, FishingCommands } from '../../../../shared/protocol/commands/fishing.js';

const CAUGHT_MESSAGE_FRAGMENT = 'зловив ';


type CreateEnqueueFullBoatDumpCommandsHandlerOptions = {
  logger?: Logger;
  scheduler: MessageScheduler;
};

const HANDLER_NAME = 'enqueue-full-boat-dump-commands';
const BOAT_LOAD_REGEX = /🚣\s*(\d+)\/(\d+)/u;
// Temporary processor-side escape hatch until boat capacity becomes proper state
// that the decider can react to without parsing catch-message text.
const DUMP_COMMANDS = [
  commands[FishingCommands.RETURN].text,
  commands[FishingCommands.SAIL].text,
] as const;

export const parseBoatLoad = (message: string): { current: number; max: number; } | null => {
  const match = message.match(BOAT_LOAD_REGEX);

  if (!match) {
    return null;
  }

  return {
    current: Number(match[1]),
    max: Number(match[2]),
  };
};

const isCatchForConfiguredPlayer = (event: MessageEventEnvelope): boolean => {
  const { addressee, message } = event.transformedEvent;
  const configuredAddressee = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

  return (
    addressee?.toLowerCase() === configuredAddressee &&
    message.toLowerCase().startsWith(CAUGHT_MESSAGE_FRAGMENT)
  );
};

export function createEnqueueFullBoatDumpCommandsHandler({
  logger,
  scheduler,
}: CreateEnqueueFullBoatDumpCommandsHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      if (!isCatchForConfiguredPlayer(data)) {
        return data;
      }

      const boatLoad = parseBoatLoad(data.transformedEvent.message);

      if (!boatLoad || boatLoad.current !== boatLoad.max) {
        return data;
      }

      for (const command of DUMP_COMMANDS) {
        scheduler.urgent.appendMessage(command);
      }

      logger?.info('Enqueued full boat dump commands', {
        event: 'boat.dump_commands_enqueued',
        addressee: data.transformedEvent.addressee,
        boatLoad,
        messageId: data.messageId,
      });

      return data;
    },
  };
}
