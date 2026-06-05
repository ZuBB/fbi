import { socketOptions } from './socket.config';

export const chatConfig = {
  socket: {
    url: 'ws://127.0.0.1:8081/chat',
    ...socketOptions,
  },
} as const;
