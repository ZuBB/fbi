import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { getTimeRotatingFileSink } from '@logtape/file';
import {
  configure,
  getAnsiColorFormatter,
  getTextFormatter,
  reset,
  type LoggerConfig,
  type Logger,
  type Sink,
} from '@logtape/logtape';
import { runtimeConfig } from '../config/runtime.js';
import { formatWarsawTimestamp, getRunLogDirectoryName } from '../utils/local-time.js';

export type LogScope = (typeof logScopes)[number];
export type { Logger };

export const logScopes = [
  'system',
  'token-manager',
  'scheduler',
  'decider',
  'processor',
] as const;

const APP_CATEGORY = 'fishingfarm';
const displayLevel = (level: string): string => level === 'warning' ? 'WARN' : level.toUpperCase();
const displayScope = (category: readonly string[]): string => category[1] ?? category.at(-1) ?? 'system';

const humanFormatter = getTextFormatter({
  timestamp: (timestamp): string => formatWarsawTimestamp(new Date(timestamp)),
  level: displayLevel,
  category: displayScope,
  format: ({ timestamp, level, category, message }): string =>
    `[${timestamp}] [${category}] [${level}] ${message}`,
});

const consoleFormatter = getAnsiColorFormatter({
  timestamp: (timestamp): string => formatWarsawTimestamp(new Date(timestamp)),
  timestampColor: 'white',
  timestampStyle: 'dim',
  level: displayLevel,
  category: displayScope,
  categoryColor: 'cyan',
  categoryStyle: null,
  format: ({ timestamp, level, category, message }): string =>
    `[${timestamp}] [${category}] [${level}] ${message}`,
});

const createWeeklySink = (
  scope: string,
  startedAt: string,
  logDir = runtimeConfig.logs.dir,
): Sink => {
  const filename = (date: Date): string => {
    const directory = getRunLogDirectoryName(date, startedAt);
    mkdirSync(path.join(logDir, directory), { recursive: true });
    return `${directory}/${scope}.log`;
  };
  return getTimeRotatingFileSink({
    directory: logDir,
    filename,
    interval: 'weekly',
    formatter: humanFormatter,
  });
};

const stdoutSink: Sink = (record): void => {
  process.stdout.write(consoleFormatter(record));
};

let initialized = false;

export const initializeLogging = async (
  options: {
    console?: boolean;
    logDir?: string;
    serviceName?: 'twitch' | 'bot' | 'migration';
    startedAt?: string;
  } = {},
): Promise<void> => {
  if (initialized) return;

  const serviceName = options.serviceName ?? 'fishingfarm';
  const sinks: Record<string, Sink> = {
    application: createWeeklySink(
      serviceName,
      options.startedAt ?? runtimeConfig.logs.startedAt,
      options.logDir,
    ),
  };
  const mirrorToConsole = options.console
    ?? (runtimeConfig.env === 'development' && !runtimeConfig.isDocker);
  if (mirrorToConsole) sinks.console = stdoutSink;

  const loggers: LoggerConfig<string, string>[] = [];
  const applicationSinks = mirrorToConsole
    ? ['application', 'console']
    : ['application'];

  for (const scope of logScopes) {
    loggers.push({
      category: [APP_CATEGORY, scope],
      sinks: applicationSinks,
      lowestLevel: 'info',
      parentSinks: 'override',
    });
  }

  loggers.push(
    {
      category: [APP_CATEGORY, 'system', 'elysia'],
      lowestLevel: 'error',
    },
    {
      category: ['logtape', 'meta'],
      sinks: applicationSinks,
      lowestLevel: 'warning',
      parentSinks: 'override',
    },
  );

  await configure({
    sinks,
    loggers,
    reset: true,
  });

  initialized = true;
};

export const shutdownLogging = async (): Promise<void> => {
  if (!initialized) return;
  initialized = false;
  await reset();
};
