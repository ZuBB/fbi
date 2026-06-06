import type { SerializedChatEvent } from './chat';
import type { ConnectionState } from './ws';

export type RuntimeMessage =
  | { type: 'chat.subscribe' }
  | { type: 'chat.event'; event: SerializedChatEvent }
  | { type: 'chat.connection-state'; state: ConnectionState }
  | { type: 'chat.server-message'; message: string };

export type ChatSubscribeResponse = {
  chatConnection: ConnectionState;
};
