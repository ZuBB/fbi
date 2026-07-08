import type { OutgoingMessagesRepository } from '../../../infra/db/index.js';
import { runtimeConfig } from '../../../shared/config/runtime.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

type OutgoingMessageQueue = {
  add(
    name: string,
    data: { outgoingMessageId: number },
    options: { jobId: string; priority: number },
  ): Promise<unknown>;
};

type CreateEnqueueFullBoatDumpCommandsHandlerOptions = {
  logger?: LoggerInstance;
  outgoingMessageQueue: OutgoingMessageQueue;
  outgoingMessagesRepository: OutgoingMessagesRepository;
};

const HANDLER_NAME = 'enqueue-full-boat-dump-commands';
const BOAT_FULL_PRIORITY = 1;
const BOAT_LOAD_REGEX = /🚣\s*(\d+)\/(\d+)/u;
// Temporary processor-side escape hatch until boat capacity becomes proper state
// that the decider can react to without parsing catch-message text.
const DUMP_COMMANDS = ['повернутись', 'виплисти'] as const;

export const parseBoatLoad = (message: string) => {
  const match = message.match(BOAT_LOAD_REGEX);

  if (!match) {
    return null;
  }

  return {
    current: Number(match[1]),
    max: Number(match[2]),
  };
};

const isCatchForConfiguredPlayer = (event: MessageEventEnvelope) => {
  const { addressee, message } = event.transformedEvent;
  const configuredAddressee = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

  return (
    addressee?.toLowerCase() === configuredAddressee &&
    message.toLowerCase().startsWith('зловив ')
  );
};

const safeJobIdPart = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, '-');

export function createEnqueueFullBoatDumpCommandsHandler({
  logger,
  outgoingMessageQueue,
  outgoingMessagesRepository,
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

      for (const [index, command] of DUMP_COMMANDS.entries()) {
        const outgoingMessageId = await outgoingMessagesRepository.createOutgoingMessage({
          channel: runtimeConfig.chatter.channelUsername,
          message: command,
        });

        await outgoingMessageQueue.add(
          'send-outgoing-message',
          { outgoingMessageId },
          {
            jobId: `full-boat-dump-${safeJobIdPart(data.messageId)}-${index + 1}`,
            priority: BOAT_FULL_PRIORITY,
          },
        );
      }

      logger?.info('Enqueued full boat dump commands', {
        addressee: data.transformedEvent.addressee,
        boatLoad,
        messageId: data.messageId,
      });

      return data;
    },
  };
}
