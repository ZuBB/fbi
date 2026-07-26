import type { Queue } from 'bullmq';

import { BoundedIdSet, type Logger } from '../../../shared/index.js';
import type { IncomingIrcMessageJobData } from '../../../shared/protocol/chatter.js';
import type { MessageEvent, TmiClient } from '../chatter-types.js';
import { toIncomingIrcMessage } from './incoming-message.mapper.js';
import type { ChatTranscript } from './chat-transcript.js';

type IncomingQueue = Pick<Queue<IncomingIrcMessageJobData>, 'add' | 'close'>;
type Options = {
  queue: IncomingQueue;
  logger: Logger;
  auditLogger: Logger;
  senderUsername: string;
  dedupeLimit: number;
  onInbound(): void;
  transcript: Pick<ChatTranscript, 'write'>;
};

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
    try {
      this.options.transcript.write(event);
    } catch (error) {
      this.options.logger.error('Failed to append observed chat transcript', {
        event: 'chat.transcript_write_failed',
        messageId: event.message.id,
        error,
      });
    }
    const incoming = toIncomingIrcMessage(event, this.options.senderUsername);
    if (incoming.self || (event.message.id && this.seenIds.has(event.message.id))) return;
    if (event.message.id) this.seenIds.add(event.message.id);
    this.options.auditLogger.info('Incoming chat message received', {
      ...metadata(client, event), text: event.message.text, stage: 'received', deliveryStatus: 'received',
    });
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
      this.options.auditLogger.info('Incoming chat message queued', {
        ...metadata(client, event), stage: 'queued', deliveryStatus: 'queued',
      });
    } catch (error) {
      this.options.auditLogger.error('Incoming chat message queue failed', {
        ...metadata(client, event), stage: 'queue_failed', deliveryStatus: 'failed', error,
      });
      this.options.logger.error('Failed to enqueue incoming IRC message', { event: 'chat.enqueue_failed', error });
    }
  }
}

export const createIncomingMessageHandler = (options: Options): IncomingMessageHandler =>
  new IncomingMessageHandler(options);
