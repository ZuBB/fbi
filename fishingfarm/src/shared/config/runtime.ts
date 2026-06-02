import path from 'node:path';

const cwd = process.cwd();
const dataDir = path.resolve(cwd, 'data');

export const runtimeConfig = {
  host: process.env.APP_HOST ?? '127.0.0.1',
  messageProcessor: {
    name: 'message-processor',
    port: Number(process.env.CHAT_WS_PORT ?? 8081),
    websocketPath: '/chat',
  },
  main: {
    name: 'main',
    port: Number(process.env.CONTROL_WS_PORT ?? 8082),
    websocketPath: '/control',
    tickIntervalMs: 1000,
  },
  redis: {
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: Number(process.env.REDIS_PORT ?? 6379),
    maxRetriesPerRequest: null,
  },
  sqlite: {
    dataDir,
    filePath: process.env.SQLITE_FILE_PATH ?? path.join(dataDir, 'fishingfarm.sqlite'),
  },
  queue: {
    chatIngress: 'chat-ingress',
    chatPersistence: 'chat-persistence',
    chatAnalysis: 'chat-analysis',
  },
} as const;
