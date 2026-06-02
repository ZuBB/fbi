import type { ContentScriptContext } from '#imports';

import { observeChat } from '@/src/content/chat/observe-chat';
import { mountOverlay } from '@/src/content/overlay/mount-overlay';
import { createSessionStore } from '@/src/content/state/session-store';
import { runtimeConfig } from '@/src/shared/config/runtime';
import type { ControlEvent } from '@/src/shared/protocol/control';
import { ChatSocket } from '@/src/ws/chat-socket';
import { ControlSocket } from '@/src/ws/control-socket';

const describeControlEvent = (event: ControlEvent) => {
  switch (event.type) {
    case 'bot.log':
      return {
        level: event.level,
        message: event.message,
      } as const;
    case 'bot.state':
      return {
        level: 'info',
        message: `Bot state changed to ${event.state}`,
      } as const;
    case 'connection.state':
      return {
        level: event.state === 'error' ? 'error' : 'info',
        message: `Control server is ${event.state}`,
      } as const;
  }
};

export async function startAddon(ctx: ContentScriptContext) {
  const store = createSessionStore();
  const chatSocket = new ChatSocket();
  const controlSocket = new ControlSocket();

  chatSocket.onConnectionStateChange((state) => {
    store.patch({ chatConnection: state });
  });

  controlSocket.onConnectionStateChange((state) => {
    store.patch({ controlConnection: state });
  });

  controlSocket.onMessage((event) => {
    if (event.type === 'bot.state') {
      store.patch({ botState: event.state });
    }

    if (event.type === 'connection.state') {
      store.patch({ controlConnection: event.state });
    }

    const logEntry = describeControlEvent(event);
    store.pushLog(logEntry.level, logEntry.message);
  });

  chatSocket.onMessage((event) => {
    if (event.type === 'server.notice') {
      store.pushLog('info', event.message);
    }
  });

  store.pushLog('info', 'Starting overlay');
  await mountOverlay({ ctx, store, controlSocket });

  observeChat({
    chatLogContainerSelector: runtimeConfig.chat.selectors.log,
    chatMessageSelector: runtimeConfig.chat.selectors.messageRootContainer.textBlockContainer.self,
    chatMessageRootSelector: runtimeConfig.chat.selectors.messageRootContainer.self,
    chatSelectors: runtimeConfig.chat.selectors,
    onMessage: (event) => {
      store.patch({
        lastChatEventAt: event.occuredAt.getTime(),
        lastChatPreview: event.message,
      });
      chatSocket.sendChatEvent(event);
    },
  });

  controlSocket.connect();
  chatSocket.connect();
  store.pushLog('info', 'Sockets connecting');
}
