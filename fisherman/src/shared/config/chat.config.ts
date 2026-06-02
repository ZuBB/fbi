import { socketOptions } from './socket.config';

export type ChatSelectors = {
  log: string;
  messageRootContainer: {
    self: string;
    author: string;
    textBlockContainer: {
      self: string;
      messageType: string;
      addressee: string;
      messageText: string;
    };
  };
};

export const chatConfig = {
  socket: {
    url: 'ws://127.0.0.1:8081/chat',
    ...socketOptions,
  },

  selectors: {
    log: '[data-test-selector="chat-scrollable-area__message-container"]',
    messageRootContainer: {
      self: '.chat-line__message-container',
      author: '.chat-author__display-name',
      textBlockContainer: {
        self: '[data-a-target="chat-line-message-body"]',
        messageType: ':scope > .text-fragment:first-child',
        addressee: '.mention-fragment',
        messageText: ':scope > [data-a-target="chat-message-text"]:last-child',
      },
    },
  },
} as const;
