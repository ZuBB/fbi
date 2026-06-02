import { socketOptions } from './socket.config';

export const chatConfig = {
  socket: {
    url: 'ws://127.0.0.1:8081/chat',
    ...socketOptions,
  },

  selectors: {
    log: '[data-test-selector="chat-scrollable-area__message-container"]',
    message: '[data-a-target="chat-line-message-body"]',
  },
};
