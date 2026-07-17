import type { Queue } from 'bullmq';

import { BoundedIdSet, type LoggerInstance } from '../../../shared/index.js';
import type { IncomingIrcMessageJobData } from '../../../shared/protocol/chatter.js';
import type { MessageEvent, TmiClient } from '../chatter-types.js';
import { toIncomingIrcMessage } from './incoming-message.mapper.js';

type IncomingQueue = Pick<Queue<IncomingIrcMessageJobData>, 'add' | 'close'>;
type Options = {
  queue: IncomingQueue;
  logger: LoggerInstance;
  messageLogger: LoggerInstance;
  senderUsername: string;
  dedupeLimit: number;
  onInbound(): void;
};

const getErrorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error);
const metadata = (client: TmiClient, event: MessageEvent): Record<string, unknown> => ({
  direction: 'incoming', channel: event.channel.toString(), messageId: event.message.id,
  author: event.user.login, generation: client.connectionStatus.generation,
});

export class IncomingMessageHandler {
  private readonly seenIds: BoundedIdSet;

  constructor(private readonly options: Options) {
    this.seenIds = new BoundedIdSet(options.dedupeLimit);
  }

  handle = async (client: TmiClient, event: MessageEvent): Promise<void> => {
    this.options.onInbound();
    const incoming = toIncomingIrcMessage(event, this.options.senderUsername);
    this.options.messageLogger.info('Incoming chat message received', {
      ...metadata(client, event), text: event.message.text, delivery: 'received',
    });
    if (incoming.self || (event.message.id && this.seenIds.has(event.message.id))) return;
    if (event.message.id) this.seenIds.add(event.message.id);
    await this.enqueue(client, event, incoming);
  };

  async stop(): Promise<void> { await this.options.queue.close(); }

  private async enqueue(
    client: TmiClient,
    event: MessageEvent,
    incoming: IncomingIrcMessageJobData,
  ): Promise<void> {
    try {
      await this.options.queue.add('incoming-message', incoming);
      this.options.messageLogger.info('Incoming chat message queued', {
        ...metadata(client, event), delivery: 'queued',
      });
    } catch (error) {
      this.options.messageLogger.error('Incoming chat message queue failed', {
        ...metadata(client, event), delivery: 'queue_failed', error: getErrorMessage(error),
      });
      this.options.logger.error('Failed to enqueue incoming IRC message', {
        message: getErrorMessage(error),
      });
    }
  }
}

export const createIncomingMessageHandler = (options: Options): IncomingMessageHandler =>
  new IncomingMessageHandler(options);
