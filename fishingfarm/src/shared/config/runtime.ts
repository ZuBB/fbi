import path from 'node:path';
import type { LogLevel } from '@logtape/logtape';

import {
  readAppEnv,
  readOptionalBoolean,
  readOptionalNumber,
  readOptionalString,
} from './env.js';
import { FISHING_BOT_NAME } from '../constants/chat.js';
import { FishingCommands } from '../protocol/commands/fishing.js';
import { SocialCommands } from '../protocol/commands/social.js';
import type { Commands } from '../protocol/commands/commands.js';
import { formatLocalTimestamp } from '../utils/local-time.js';

const cwd = process.cwd();
const appEnv = readAppEnv();
const appStateDirName = appEnv === 'production' ? 'prod' : 'local';
const appStateDir = path.resolve(cwd, 'app-state', appStateDirName);
const defaultDataDir = path.join(appStateDir, 'data');
const startupTimestamp = formatLocalTimestamp();
const defaultLogsDir = path.join(
  appStateDir,
  appEnv === 'production' ? `logs-${startupTimestamp}` : 'logs',
);
const queuePrefix = readOptionalString('QUEUE_PREFIX', `fbi.${appStateDirName}`);
const sqliteFilePath = path.resolve(
  readOptionalString('SQLITE_FILE_PATH', path.join(defaultDataDir, 'fishingfarm.sqlite')),
);
const dataDir = path.dirname(sqliteFilePath);
const logsDir = path.resolve(readOptionalString('LOG_DIR', defaultLogsDir));

const portOptions = { integer: true, min: 1, max: 65535 };
const intervalOptions = { integer: true, min: 1 };
const logLevels = ['TRACE', 'DEBUG', 'INFO', 'WARN', 'WARNING', 'ERROR', 'FATAL'] as const;

const readLogLevel = (name: string, fallback: LogLevel): LogLevel => {
  const value = readOptionalString(name, fallback).toUpperCase();
  if ((logLevels as readonly string[]).includes(value)) {
    return (value === 'WARN' ? 'warning' : value.toLowerCase()) as LogLevel;
  }
  throw new Error(`Invalid ${name} "${value}". Expected one of: ${logLevels.join(', ')}.`);
};

const twitch = {
  senderUsername: 'gazdazubb',
  senderUserId: '1392174604',
  channelUsername: FISHING_BOT_NAME,
  channelUserId: '1486257319',
};

const developmentSkipCommandSendingCommands = [
  FishingCommands.FISHING,
  SocialCommands.SCOUT,
] satisfies Commands[];

const parseSkipCommandSendingCommandIds = (value: string): Set<Commands> => {
  return new Set(
    value
      .split(',')
      .map((part): string => part.trim())
      .filter((part): part is Commands => part.length > 0),
  );
};

export const readSkipCommandSendingCommandIds = (
  env: NodeJS.ProcessEnv = process.env,
  resolvedAppEnv = readAppEnv(env),
): Set<Commands> => {
  const rawValue = env.SKIP_COMMAND_SENDING_COMMANDS;

  if (rawValue !== undefined) {
    return parseSkipCommandSendingCommandIds(rawValue);
  }

  return new Set<Commands>(
    resolvedAppEnv === 'development' ? developmentSkipCommandSendingCommands : [],
  );
};

export const readApplySqliteMigrations = (
  env: NodeJS.ProcessEnv = process.env,
  resolvedAppEnv = readAppEnv(env),
): boolean => {
  return readOptionalBoolean(
    'SQLITE_APPLY_MIGRATIONS',
    resolvedAppEnv === 'production',
    env,
  );
};

export const runtimeConfig = {
  env: appEnv,
  host: readOptionalString('APP_HOST', appEnv === 'production' ? '0.0.0.0' : '127.0.0.1'),
  listener: {
    name: 'listener',
    port: 8081,
    websocketPath: '/chat',
  },
  chatter: {
    senderUsername: twitch.senderUsername,
    senderUserId: twitch.senderUserId,
    channelUsername: twitch.channelUsername,
    channelUserId: twitch.channelUserId,
  },
  tokenManager: {
    provider: 'twitch',
    purpose: 'chat',
    clientId: process.env.TWITCH_CLIENT_ID ?? '',
    clientSecret: process.env.TWITCH_CLIENT_SECRET ?? '',
    initialRefreshToken: process.env.TWITCH_INITIAL_REFRESH_TOKEN ?? '',
    refreshSkewMs: readOptionalNumber(
      'TWITCH_TOKEN_REFRESH_SKEW_MS',
      5 * 60 * 1000,
      intervalOptions,
    ),
    pollIntervalMs: readOptionalNumber(
      'TOKEN_MANAGER_POLL_INTERVAL_MS',
      60 * 1000,
      intervalOptions,
    ),
  },
  decider: {
    name: 'decider',
    pollIntervalMs: readOptionalNumber('DECIDER_POLL_INTERVAL_MS', 2000, intervalOptions),
  },
  commands: {
    skipCommandSendingCommandIds: readSkipCommandSendingCommandIds(process.env, appEnv),
  },
  ollama: {
    host: readOptionalString('OLLAMA_HOST', 'http://127.0.0.1:11434'),
    fishingPoliceModel: readOptionalString('FISHING_POLICE_OLLAMA_MODEL', 'qwen3:8b'),
    keepAlive: readOptionalString('FISHING_POLICE_OLLAMA_KEEP_ALIVE', '30s'),
  },
  main: {
    name: 'main',
    port: readOptionalNumber('CONTROL_WS_PORT', 8082, portOptions),
    websocketPath: '/control',
    tickIntervalMs: 1000,
  },
  redis: {
    host: readOptionalString('REDIS_HOST', '127.0.0.1'),
    port: readOptionalNumber('REDIS_PORT', 6379, portOptions),
    maxRetriesPerRequest: null,
  },
  sqlite: {
    dataDir,
    filePath: sqliteFilePath,
    applyMigrations: readApplySqliteMigrations(process.env, appEnv),
    relpath: path.relative(cwd, sqliteFilePath),
  },
  logs: {
    dir: logsDir,
    levels: {
      system: readLogLevel('SYSTEM_LOG_LEVEL', 'info'),
      network: readLogLevel('NETWORK_LOG_LEVEL', 'trace'),
      auth: readLogLevel('AUTH_LOG_LEVEL', 'info'),
      scheduler: readLogLevel('SCHEDULER_LOG_LEVEL', 'info'),
      decider: readLogLevel('DECIDER_LOG_LEVEL', 'info'),
      processor: readLogLevel('PROCESSOR_LOG_LEVEL', 'info'),
    },
  },
  queue: {
    prefix: queuePrefix,
    chatterIncoming: `${queuePrefix}.chatter.incoming`,
    ollamaQuestions: `${queuePrefix}.ollama.questions`,
  },
} as const;
