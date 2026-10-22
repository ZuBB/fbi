import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { inspect } from 'node:util';

import { getTimeRotatingFileSink } from '@logtape/file';
import {
  configure,
  getAnsiColorFormatter,
  getLogger,
  getTextFormatter,
  reset,
  type LoggerConfig,
  type Logger,
  type Sink,
} from '@logtape/logtape';

import { runtimeConfig } from '../config/runtime.js';
import {
  formatWarsawTimestamp,
  getRunLogDirectoryName,
} from '../utils/local-time.js';

const WARNING_VALUE = 'warning';
const WARN_VALUE = 'WARN';
const SYSTEM_VALUE = 'system';
const WEEKLY_VALUE = 'weekly';
const INFO_VALUE = 'info';
const OVERRIDE_VALUE = 'override';
const ELYSIA_VALUE = 'elysia';
const ERROR_VALUE = 'error';
const LOGTAPE_VALUE = 'logtape';
const META_VALUE = 'meta';
const LOG_PROPERTY_DEPTH = 6;

export type LogScope = (typeof logScopes)[number];
export type { Logger };

export const logScopes = [
  'system',
  'token-manager',
  'scheduler',
  'fishing-police',
  'dispatcher',
  'processor',
] as const;

const APP_CATEGORY = 'fishingfarm';

export const getAppLogger = (scope: string): Logger =>
  getLogger([APP_CATEGORY, scope]);

export const getSystemLogger = (): Logger => getAppLogger(SYSTEM_VALUE);

export const getElysiaLoggerCategory = (): [string, string, string] => [
  APP_CATEGORY,
  SYSTEM_VALUE,
  ELYSIA_VALUE,
];

const displayLevel = (level: string): string =>
  level === WARNING_VALUE ? WARN_VALUE : level.toUpperCase();
const displayScope = (category: readonly string[]): string =>
  category[1] ?? category.at(-1) ?? SYSTEM_VALUE;
const displayProperties = (properties: Record<string, unknown>): string =>
  Object.keys(properties).length === 0
    ? ''
    : ` ${inspect(properties, {
        breakLength: Infinity,
        colors: false,
        compact: true,
        depth: LOG_PROPERTY_DEPTH,
      })}`;

const humanFormatter = getTextFormatter({
  timestamp: (timestamp): string => formatWarsawTimestamp(new Date(timestamp)),
  level: displayLevel,
  category: displayScope,
  format: ({ timestamp, level, category, message, record }): string =>
    `[${timestamp}] [${category}] [${level}] ${message}${displayProperties(record.properties)}`,
});

const consoleFormatter = getAnsiColorFormatter({
  timestamp: (timestamp): string => formatWarsawTimestamp(new Date(timestamp)),
  timestampColor: 'white',
  timestampStyle: 'dim',
  level: displayLevel,
  category: displayScope,
  categoryColor: 'cyan',
  categoryStyle: null,
  format: ({ timestamp, level, category, message, record }): string =>
    `[${timestamp}] [${category}] [${level}] ${message}${displayProperties(record.properties)}`,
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
    interval: WEEKLY_VALUE,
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
  const mirrorToConsole =
    options.console ??
    (runtimeConfig.env === 'development' && !runtimeConfig.isDocker);
  if (mirrorToConsole) sinks.console = stdoutSink;

  const loggers: LoggerConfig<string, string>[] = [];
  const applicationSinks = mirrorToConsole
    ? ['application', 'console']
    : ['application'];

  for (const scope of logScopes) {
    loggers.push({
      category: [APP_CATEGORY, scope],
      sinks: applicationSinks,
      lowestLevel: INFO_VALUE,
      parentSinks: OVERRIDE_VALUE,
    });
  }

  loggers.push(
    {
      category: getElysiaLoggerCategory(),
      lowestLevel: ERROR_VALUE,
    },
    {
      category: [LOGTAPE_VALUE, META_VALUE],
      sinks: applicationSinks,
      lowestLevel: WARNING_VALUE,
      parentSinks: OVERRIDE_VALUE,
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
