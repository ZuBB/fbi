export const gameMatches = ['https://www.twitch.tv/homkasfishingbot'];

export const CHAT_SOCKET_URL = 'ws://127.0.0.1:8081/chat';
export const CONTROL_SOCKET_URL = 'ws://127.0.0.1:8082/control';
export const CHAT_MESSAGES_CONTAINER_SELECTOR =
  '[data-test-selector="chat-scrollable-area__message-container"]';

export const runtimeConfig = {
  chatSocketUrl: CHAT_SOCKET_URL,
  controlSocketUrl: CONTROL_SOCKET_URL,
  overlayName: 'fisherman-overlay',
  chatMessagesContainerSelector: CHAT_MESSAGES_CONTAINER_SELECTOR,
  socket: {
    maxQueueSize: 100,
    reconnect: {
      initialDelayMs: 1000,
      maxDelayMs: 15000,
    },
  },
} as const;
