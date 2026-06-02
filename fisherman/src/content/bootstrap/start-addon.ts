import type { ContentScriptContext } from '#imports';

import { observeChat } from '@/src/content/chat/observe-chat';
import { mountOverlay } from '@/src/content/overlay/mount-overlay';
import { createSessionStore } from '@/src/content/state/session-store';
import { runtimeConfig } from '@/src/shared/config/runtime';
import { ChatSocket } from '@/src/ws/chat-socket';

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

  observeChat({
    chatLogContainerSelector: runtimeConfig.chat.selectors.log,
    chatMessageSelector: runtimeConfig.chat.selectors.messageRootContainer.textBlockContainer.self,
    chatMessageRootSelector: runtimeConfig.chat.selectors.messageRootContainer.self,
    onMessage: (event) => {
      store.patch({
        lastChatEventAt: event.occuredAt.getTime(),
        lastChatPreview: event.message,
      });
      chatSocket.sendChatEvent(event);
    },
  });

  chatSocket.connect();
  store.pushLog('info', 'Chat socket connecting');
}
