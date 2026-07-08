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

type CreateEnqueueFlippedBoatSailCommandHandlerOptions = {
  logger?: LoggerInstance;
  outgoingMessageQueue: OutgoingMessageQueue;
  outgoingMessagesRepository: OutgoingMessagesRepository;
};

const HANDLER_NAME = 'enqueue-flipped-boat-sail-command';
const FLIPPED_BOAT_PRIORITY = 1;
const SAIL_COMMAND = 'виплисти';
const FLIPPED_BOAT_MARKERS = [
  'Прибило до берега',
  'Хвиля перевернула човен',
] as const;

const isForConfiguredPlayer = (event: MessageEventEnvelope) => {
  const configuredAddressee = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

  return event.transformedEvent.addressee?.toLowerCase() === configuredAddressee;
};

export const isFlippedBoatMessage = (message: string) => {
  return FLIPPED_BOAT_MARKERS.some((marker) => message.includes(marker));
};

const safeJobIdPart = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, '-');

export function createEnqueueFlippedBoatSailCommandHandler({
  logger,
  outgoingMessageQueue,
  outgoingMessagesRepository,
}: CreateEnqueueFlippedBoatSailCommandHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      if (!isForConfiguredPlayer(data) || !isFlippedBoatMessage(data.transformedEvent.message)) {
        return data;
      }

      // Temporary processor-side recovery command until boat/location state
      // lets the decider react to flipped-boat broadcasts directly.
      const outgoingMessageId = await outgoingMessagesRepository.createOutgoingMessage({
        channel: runtimeConfig.chatter.channelUsername,
        message: SAIL_COMMAND,
      });

      await outgoingMessageQueue.add(
        'send-outgoing-message',
        { outgoingMessageId },
        {
          jobId: `flipped-boat-sail-${safeJobIdPart(data.messageId)}`,
          priority: FLIPPED_BOAT_PRIORITY,
        },
      );

      logger?.info('Enqueued flipped boat sail command', {
        addressee: data.transformedEvent.addressee,
        messageId: data.messageId,
      });

      return data;
    },
  };
}
