import type { Queue } from 'bullmq';

const INCOMING_MESSAGE_VALUE = 'incoming-message';

import { BoundedIdSet, type Logger } from '../../../shared/index.js';
import type { IncomingIrcMessageJobData } from '../../../shared/protocol/chatter.js';
import type { MessageEvent, TmiClient } from '../chatter-types.js';
import type { ChatTranscript } from './chat-transcript.js';
import { toIncomingIrcMessage } from './incoming-message.mapper.js';

type IncomingQueue = Pick<Queue<IncomingIrcMessageJobData>, 'add' | 'close'>;
type Options = {
  // Only the main player's connection forwards chat; every connection sees
  // the same channel, so the others only count it as inbound activity.
  readsChat: boolean;
  queue: IncomingQueue;
  logger: Logger;
  senderUsername: string;
  dedupeLimit: number;
  onInbound(): void;
  transcript: Pick<ChatTranscript, 'write'>;
};

export class IncomingMessageHandler {
  private readonly seenIds: BoundedIdSet;

  constructor(private readonly options: Options) {
    this.seenIds = new BoundedIdSet(options.dedupeLimit);
  }

  handle = async (client: TmiClient, event: MessageEvent): Promise<void> => {
    this.options.onInbound();
    if (!this.options.readsChat) return;
    try {
      this.options.transcript.write(event);
    } catch (error) {
      this.options.logger.error('Failed to append observed chat transcript', {
        messageId: event.message.id,
        error,
      });
    }
    const incoming = toIncomingIrcMessage(event, this.options.senderUsername);
    // Own messages are enqueued too: the processor records them so reply
    // matching can detect commands typed by hand on a bot-driven account.
    if (event.message.id && this.seenIds.has(event.message.id)) return;
    if (event.message.id) this.seenIds.add(event.message.id);
    await this.enqueue(client, event, incoming);
  };

  async stop(): Promise<void> {
    await this.options.queue.close();
  }

  private async enqueue(
    client: TmiClient,
    event: MessageEvent,
    incoming: IncomingIrcMessageJobData,
  ): Promise<void> {
    try {
      await this.options.queue.add(INCOMING_MESSAGE_VALUE, incoming, {
        jobId: event.message.id || undefined,
      });
    } catch (error) {
      this.options.logger.error(
        `Failed to enqueue incoming IRC message: ${String(error)}`,
      );
    }
  }
}

export const createIncomingMessageHandler = (
  options: Options,
): IncomingMessageHandler => new IncomingMessageHandler(options);
