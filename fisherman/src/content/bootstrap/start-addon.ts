import type { ContentScriptContext } from '#imports';

import { observeChat } from '@/src/content/chat/observe-chat';
import { mountOverlay } from '@/src/content/overlay/mount-overlay';
import { createSessionStore } from '@/src/content/state/session-store';
import { ChatSocket } from '@/src/ws/chat-socket';

const SEND_CHAT_EVENTS = true;
const LOG_CHAT_EVENTS = false;

export async function startAddon(ctx: ContentScriptContext) {
  const store = createSessionStore({
    controlConnection: 'closed',
    botState: 'disabled',
  });
  const chatSocket = new ChatSocket();

  chatSocket.onConnectionStateChange((state) => {
    store.patch({ chatConnection: state });
  });

  chatSocket.onMessage((event) => {
    if (event.type === 'server.notice') {
      store.pushLog('info', event.message);
    }
  });

  store.pushLog('info', 'Starting overlay');
  store.pushLog('info', 'Control socket disabled');
  await mountOverlay({ ctx, store });

  observeChat((event) => {
    store.patch({
      lastChatEventAt: event.occuredAt.getTime(),
      lastChatPreview: event.message,
    });

    if (SEND_CHAT_EVENTS) {
      chatSocket.sendChatEvent(event);
    }

    if (LOG_CHAT_EVENTS) {
      const { nodeHTML, ...rest } = event;
      console.log('info', JSON.stringify(rest, null, 2));
    }
  });

  chatSocket.connect();
  store.pushLog('info', 'Chat socket connecting');
}
