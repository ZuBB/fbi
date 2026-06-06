import { socketOptions } from './socket.config';

const DEFAULT_HOSTNAME = '127.0.0.1';
const target_hostname = process.env.TARGET_HOSTNAME || DEFAULT_HOSTNAME;

export const chatConfig = {
  socket: {
    url: `ws://${target_hostname}:8081/chat`,
    ...socketOptions,
  },
} as const;
