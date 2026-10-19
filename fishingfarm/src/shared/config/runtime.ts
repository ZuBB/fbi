import path from 'node:path';

import { FISHING_BOT_NAME } from '../constants/chat.js';
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../constants/time.js';
import type { Commands } from '../protocol/commands/commands.js';
import { FishingCommands } from '../protocol/commands/fishing.js';
import { SocialCommands } from '../protocol/commands/social.js';
import { formatWarsawTimestamp } from '../utils/local-time.js';
import {
  readAppEnv,
  readOptionalBoolean,
  readOptionalNumber,
  readOptionalString,
} from './env.js';

const MAXIMUM_PORT = 65535;
const DEFAULT_API_PORT = 8081;
const DEFAULT_TOKEN_REFRESH_MINUTES = 5;
const DEFAULT_DECIDER_POLL_INTERVAL_MS = 2000;
const DEFAULT_CONTROL_PORT = 8082;
const DEFAULT_REDIS_PORT = 6379;
const DEFAULT_DISPATCHER_REPLY_TIMEOUT_MS = 30_000;

const TEXT__VALUE = ',';
const DEVELOPMENT_VALUE = 'development';
const SQLITE_APPLY_MIGRATIONS_VALUE = 'SQLITE_APPLY_MIGRATIONS';
const PRODUCTION_VALUE = 'production';

const cwd = process.cwd();
const appEnv = readAppEnv();
const appStateDirName = appEnv === 'production' ? 'prod' : 'local';
const appStateDir = path.resolve(cwd, 'app-state', appStateDirName);
const defaultDataDir = path.join(appStateDir, 'data');
const startupTimestamp = formatWarsawTimestamp();
const defaultLogsDir = path.join(appStateDir, 'logs');
const queuePrefix = readOptionalString(
  'QUEUE_PREFIX',
  `fbi.${appStateDirName}`,
);
const sqliteFilePath = path.resolve(
  readOptionalString(
    'SQLITE_FILE_PATH',
    path.join(defaultDataDir, 'fishingfarm.sqlite'),
  ),
);
const dataDir = path.dirname(sqliteFilePath);
const logsDir = path.resolve(readOptionalString('LOG_DIR', defaultLogsDir));

export enum AutomationMode {
  // The decider, permanent schedules, and processor reactions drive the game.
  Legacy = 'legacy',
  // Drills under the player dispatcher drive the game.
  Dispatcher = 'dispatcher',
}

export const readAutomationMode = (
  env: NodeJS.ProcessEnv = process.env,
): AutomationMode => {
  const value = env.AUTOMATION_MODE?.trim() || AutomationMode.Legacy;
  const mode = Object.values(AutomationMode).find(
    (candidate): boolean => candidate === value,
  );

  if (!mode) {
    throw new Error(
      `Invalid AUTOMATION_MODE "${value}". Expected one of: ${Object.values(AutomationMode).join(', ')}`,
    );
  }

  return mode;
};

const portOptions = { integer: true, min: 1, max: MAXIMUM_PORT };
const intervalOptions = { integer: true, min: 1 };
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
      .split(TEXT__VALUE)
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
    resolvedAppEnv === DEVELOPMENT_VALUE
      ? developmentSkipCommandSendingCommands
      : [],
  );
};

export const readApplySqliteMigrations = (
  env: NodeJS.ProcessEnv = process.env,
  resolvedAppEnv = readAppEnv(env),
): boolean => {
  return readOptionalBoolean(
    SQLITE_APPLY_MIGRATIONS_VALUE,
    resolvedAppEnv === PRODUCTION_VALUE,
    env,
  );
};

export const runtimeConfig = {
  env: appEnv,
  isDocker: readOptionalBoolean('RUNNING_IN_DOCKER', false),
  host: readOptionalString(
    'APP_HOST',
    appEnv === 'production' ? '0.0.0.0' : '127.0.0.1',
  ),
  listener: {
    name: 'listener',
    port: DEFAULT_API_PORT,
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
      DEFAULT_TOKEN_REFRESH_MINUTES *
        SECONDS_PER_MINUTE *
        MILLISECONDS_PER_SECOND,
      intervalOptions,
    ),
    pollIntervalMs: readOptionalNumber(
      'TOKEN_MANAGER_POLL_INTERVAL_MS',
      SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND,
      intervalOptions,
    ),
  },
  decider: {
    name: 'decider',
    pollIntervalMs: readOptionalNumber(
      'DECIDER_POLL_INTERVAL_MS',
      DEFAULT_DECIDER_POLL_INTERVAL_MS,
      intervalOptions,
    ),
  },
  commands: {
    skipCommandSendingCommandIds: readSkipCommandSendingCommandIds(
      process.env,
      appEnv,
    ),
  },
  automation: {
    mode: readAutomationMode(),
    // Dispatcher commands are recorded but not sent until this is turned off.
    dispatcherDryRun: readOptionalBoolean(
      'DISPATCHER_DRY_RUN',
      appEnv === DEVELOPMENT_VALUE,
    ),
    replyTimeoutMs: readOptionalNumber(
      'DISPATCHER_REPLY_TIMEOUT_MS',
      DEFAULT_DISPATCHER_REPLY_TIMEOUT_MS,
      intervalOptions,
    ),
  },
  ollama: {
    host: readOptionalString('OLLAMA_HOST', 'http://127.0.0.1:11434'),
    fishingPoliceModel: readOptionalString(
      'FISHING_POLICE_OLLAMA_MODEL',
      'qwen3:8b',
    ),
    keepAlive: readOptionalString('FISHING_POLICE_OLLAMA_KEEP_ALIVE', '30s'),
  },
  main: {
    name: 'main',
    port: readOptionalNumber(
      'CONTROL_WS_PORT',
      DEFAULT_CONTROL_PORT,
      portOptions,
    ),
    websocketPath: '/control',
    tickIntervalMs: MILLISECONDS_PER_SECOND,
  },
  redis: {
    host: readOptionalString('REDIS_HOST', '127.0.0.1'),
    port: readOptionalNumber('REDIS_PORT', DEFAULT_REDIS_PORT, portOptions),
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
    startedAt: startupTimestamp,
  },
  queue: {
    prefix: queuePrefix,
    chatterIncoming: `${queuePrefix}.chatter.incoming`,
    ollamaQuestions: `${queuePrefix}.ollama.questions`,
  },
} as const;
