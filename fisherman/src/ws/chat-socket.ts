import { runtimeConfig } from '@/src/shared/config/runtime';
import type {
  ChatEvent,
  ChatSocketIncoming,
  ChatSocketOutgoing,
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

  sendChatEvent(event: ChatEvent) {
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
