import type { ContentScriptContext } from '#imports';

import { observeChat } from '@/src/content/chat/observe-chat';
import { mountOverlay } from '@/src/content/overlay/mount-overlay';
import { createSessionStore } from '@/src/content/state/session-store';
import type {
  ChatSubscribeResponse,
  RuntimeMessage,
} from '@/src/shared/protocol/runtime-message';
import { serializeChatEvent } from '@/src/ws/chat-socket';

const SEND_CHAT_EVENTS = true;
const LOG_CHAT_EVENTS = false;

export async function startAddon(ctx: ContentScriptContext) {
  const store = createSessionStore({
    controlConnection: 'closed',
    botState: 'disabled',
  });
  browser.runtime.onMessage.addListener((message: RuntimeMessage) => {
    if (message.type === 'chat.connection-state') {
      store.patch({ chatConnection: message.state });
      return;
    }

    if (message.type === 'chat.server-message') {
      store.pushLog('info', message.message);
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
      browser.runtime
        .sendMessage({
          type: 'chat.event',
          event: serializeChatEvent(event),
        } satisfies RuntimeMessage)
        .catch((error: unknown) => {
          console.error('Failed to forward chat event', error);
        });
    }

    if (LOG_CHAT_EVENTS) {
      const { nodeHTML, ...rest } = event;
      console.log('info', JSON.stringify(rest, null, 2));
    }
  });

  const response = await browser.runtime.sendMessage({
    type: 'chat.subscribe',
  } satisfies RuntimeMessage) as ChatSubscribeResponse | undefined;

  if (response) {
    store.patch({ chatConnection: response.chatConnection });
  }

  store.pushLog('info', 'Chat socket connecting');
}
