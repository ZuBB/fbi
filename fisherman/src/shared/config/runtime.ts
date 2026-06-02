export const gameMatches = ['https://www.twitch.tv/homkasfishingbot'];

export const CHAT_SOCKET_URL = 'ws://127.0.0.1:8081/chat';
export const CONTROL_SOCKET_URL = 'ws://127.0.0.1:8082/control';
export const CHAT_LOG_CONTAINER_SELECTOR =
  '[data-test-selector="chat-scrollable-area__message-container"]';
export const CHAT_MESSAGE_SELECTOR = '[data-a-target="chat-line-message-body"]';
export const SOCKET_RUNTIME_CONFIG = {
  maxQueueSize: 100,
  reconnect: {
    initialDelayMs: 1000,
    maxDelayMs: 15000,
  },
} as const;

export const runtimeConfig = {
  chat: {
    socketUrl: CHAT_SOCKET_URL,
    logContainerSelector: CHAT_LOG_CONTAINER_SELECTOR,
    messageSelector: CHAT_MESSAGE_SELECTOR,
    socket: SOCKET_RUNTIME_CONFIG,
  },
  dashboard: {
    socketUrl: CONTROL_SOCKET_URL,
    overlayName: 'fisherman-overlay',
    socket: SOCKET_RUNTIME_CONFIG,
  },
} as const;
