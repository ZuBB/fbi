import type { ChatSubscribeResponse, RuntimeMessage } from '@/src/shared/protocol/runtime-message';
import type { ConnectionState } from '@/src/shared/protocol/ws';
import { ChatSocket } from '@/src/ws/chat-socket';

const chatSocket = new ChatSocket();
const chatSubscribers = new Set<number>();

const sendToChatSubscriber = (tabId: number, message: RuntimeMessage) => {
  browser.tabs.sendMessage(tabId, message).catch(() => {
    chatSubscribers.delete(tabId);
  });
};

const broadcastChatMessage = (message: RuntimeMessage) => {
  chatSubscribers.forEach((tabId) => sendToChatSubscriber(tabId, message));
};

const broadcastChatConnectionState = (state: ConnectionState) => {
  broadcastChatMessage({ type: 'chat.connection-state', state });
};

chatSocket.onConnectionStateChange(broadcastChatConnectionState);

chatSocket.onMessage((event) => {
  if (event.type === 'server.notice') {
    broadcastChatMessage({ type: 'chat.server-message', message: event.message });
  }
});

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener((details) => {
    console.info('Fisherman addon installed', {
      id: browser.runtime.id,
      reason: details.reason,
    });
  });

  browser.runtime.onMessage.addListener(
    (message: RuntimeMessage, sender): ChatSubscribeResponse | undefined => {
      if (message.type === 'chat.subscribe') {
        const tabId = sender.tab?.id;

        if (tabId !== undefined) {
          chatSubscribers.add(tabId);
        }

        chatSocket.connect();

        return {
          chatConnection: chatSocket.connectionState,
        };
      }

      if (message.type === 'chat.event') {
        chatSocket.sendChatEvent(message.event);
      }

      return undefined;
    },
  );
});
