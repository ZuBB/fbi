import { runtimeConfig } from '@/src/shared/config/runtime';
import type {
  ChatEvent,
  ChatSocketIncoming,
  ChatSocketOutgoing,
  SerializedChatEvent,
} from '@/src/shared/protocol/chat';
import { BaseWebSocket } from '@/src/ws/base-websocket';

export class ChatSocket extends BaseWebSocket<
  ChatSocketIncoming,
  ChatSocketOutgoing
> {
  constructor(url = runtimeConfig.chat.socket.url) {
    super({
      name: 'chat',
      url,
      maxQueueSize: runtimeConfig.chat.socket.maxQueueSize,
      reconnect: runtimeConfig.chat.socket.reconnect,
    });
  }

  sendChatEvent(event: ChatSocketOutgoing) {
    this.send(event);
  }

  protected parseIncoming(raw: string) {
    try {
      return JSON.parse(raw) as ChatSocketIncoming;
    } catch {
      return null;
    }
  }
}

export function serializeChatEvent(event: ChatEvent): SerializedChatEvent {
  return {
    ...event,
    occuredAt: event.occuredAt.toISOString(),
  };
}
