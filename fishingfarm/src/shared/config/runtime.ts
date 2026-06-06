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
  communicator: {
    senderUsername: process.env.TWITCH_SENDER_USERNAME ?? 'gazdazubb',
    senderUserId: process.env.TWITCH_SENDER_USER_ID ?? '1392174604',
    channelUsername: process.env.TWITCH_CHANNEL_USERNAME ?? 'homkasfishingbot',
    channelUserId: process.env.TWITCH_CHANNEL_USER_ID ?? '1486257319',
  },
  tokenManager: {
    provider: 'twitch',
    purpose: 'chat',
    clientId: process.env.TWITCH_CLIENT_ID ?? '',
    clientSecret: process.env.TWITCH_CLIENT_SECRET ?? '',
    initialRefreshToken: process.env.TWITCH_INITIAL_REFRESH_TOKEN ?? '',
    refreshSkewMs: Number(process.env.TWITCH_TOKEN_REFRESH_SKEW_MS ?? 5 * 60 * 1000),
    pollIntervalMs: Number(process.env.TOKEN_MANAGER_POLL_INTERVAL_MS ?? 60 * 1000),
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
    communicatorIncoming: 'communicator.incoming',
    communicatorOutgoing: 'communicator.outgoing',
  },
} as const;
