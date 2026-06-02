import path from 'node:path';

const cwd = process.cwd();
const dataDir = path.resolve(cwd, 'data');

export const runtimeConfig = {
  host: process.env.APP_HOST ?? '127.0.0.1',
  listener: {
    name: 'listener',
    port: Number(process.env.CHAT_WS_PORT ?? 8081),
    websocketPath: '/chat',
  },
  processor: {
    name: 'processor',
  },
  decider: {
    name: 'decider',
    pollIntervalMs: Number(process.env.DECIDER_POLL_INTERVAL_MS ?? 2000),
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
    chatValidate: 'chat.validate',
    chatNormalizeMessage: 'chat.normalize.message',
    chatValidateAuthor: 'chat.validate.author',
    chatDecipherMessageType: 'chat.decipher-message-type',
    chatValidateAddressee: 'chat.validate.addressee',
    chatPersisted: 'chat.persisted',
    chatPersistMessage: 'chat.persist.message',
  },
} as const;
