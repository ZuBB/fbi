import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { inspect } from 'node:util';
import { getTimeRotatingFileSink } from '@logtape/file';
import {
  configure,
  getJsonLinesFormatter,
  getTextFormatter,
  reset,
  withFilter,
  type LoggerConfig,
  type Logger,
  type LogRecord,
  type LogLevel,
  type Sink,
  type TextFormatter,
} from '@logtape/logtape';
import { redactByField, redactByPattern, type RedactionPattern } from '@logtape/redaction';
import { runtimeConfig } from '../config/runtime.js';
import { formatWarsawTimestamp, getWeeklyLogDirectoryName } from '../utils/local-time.js';

export type LogScope = (typeof logScopes)[number];
export type { Logger };
type DisposableSink = Sink & Partial<Disposable & AsyncDisposable>;

export const logScopes = [
  'system',
  'network',
  'auth',
  'scheduler',
  'decider',
  'processor',
] as const;

const APP_CATEGORY = 'fishingfarm';
const REDACTED = '[***]';
const fieldPatterns = [
  /^(?:access[_-]?token|authorization|api[_-]?key|client[_-]?secret)$/i,
  /^(?:cookie|credential|credentials|pass|password|refresh[_-]?token|secret|token)$/i,
];
const passPattern: RedactionPattern = {
  pattern: /\bPASS\s+\S+/gi,
  replacement: 'PASS [***]',
};

const ansi = {
  reset: '\u001B[0m',
  time: '\u001B[90m',
  scope: '\u001B[36m',
  levels: {
    trace: '\u001B[90m',
    debug: '\u001B[34m',
    info: '\u001B[32m',
    warning: '\u001B[33m',
    error: '\u001B[31m',
    fatal: '\u001B[1;31m',
  } satisfies Record<LogLevel, string>,
};

const displayLevel = (level: LogLevel): string => level === 'warning' ? 'WARN' : level.toUpperCase();
const displayScope = (category: readonly string[]): string => category[1] ?? category.at(-1) ?? 'system';
const colorize = (color: string, value: string): string => `${color}${value}${ansi.reset}`;

const humanFormatter = getTextFormatter({
  timestamp: (timestamp): string => formatWarsawTimestamp(new Date(timestamp)),
  level: displayLevel,
  category: displayScope,
  format: ({ timestamp, level, category, message, record }): string => {
    const fields = Object.keys(record.properties).length === 0
      ? ''
      : ` ${inspect(record.properties, { colors: false, compact: true, depth: null })}`;
    return `[${timestamp}] [${category}] [${level}] ${message}${fields}`;
  },
});

const consoleFormatter = getTextFormatter({
  timestamp: (timestamp): string => formatWarsawTimestamp(new Date(timestamp)),
  level: displayLevel,
  category: displayScope,
  format: ({ timestamp, level, category, message, record }): string => {
    const time = colorize(ansi.time, `[${timestamp}]`);
    const scope = colorize(ansi.scope, `[${category}]`);
    const logLevel = colorize(ansi.levels[record.level], `[${level}]`);
    return `${time} ${scope} ${logLevel} ${message}`;
  },
});

const jsonFormatter = getJsonLinesFormatter({
  categorySeparator: (category): string => displayScope(category),
  message: 'rendered',
  properties: 'flatten',
});

const redactFormatter = (formatter: TextFormatter): TextFormatter => {
  return redactByPattern(formatter, [passPattern]);
};

const redactSink = (sink: Sink): Sink => redactByField(sink, {
  fieldPatterns,
  action: (): string => REDACTED,
});

const normalizeValue = (value: unknown, seen = new WeakSet<object>()): unknown => {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
      cause: normalizeValue(value.cause, seen),
      ...('code' in value ? { code: value.code } : {}),
    };
  }
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((item): unknown => normalizeValue(item, seen));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeValue(item, seen)]));
};

const withSafeProperties = (sink: Sink): Sink => {
  const wrapped: DisposableSink = (record: LogRecord): void => sink({
    ...record,
    properties: normalizeValue(record.properties) as Record<string, unknown>,
  });
  const disposable = sink as DisposableSink;
  if (disposable[Symbol.dispose]) {
    wrapped[Symbol.dispose] = (): void => disposable[Symbol.dispose]?.();
  }
  if (disposable[Symbol.asyncDispose]) {
    wrapped[Symbol.asyncDispose] = async (): Promise<void> => disposable[Symbol.asyncDispose]?.();
  }
  return wrapped;
};

const createWeeklySink = (
  scope: string,
  extension: 'log' | 'jsonl',
  formatter: TextFormatter,
  nonBlocking: boolean,
  logDir = runtimeConfig.logs.dir,
): Sink => {
  const filename = (date: Date): string => {
    const week = getWeeklyLogDirectoryName(date);
    mkdirSync(path.join(logDir, week), { recursive: true });
    return `${week}/${scope}.${extension}`;
  };
  return redactSink(withSafeProperties(getTimeRotatingFileSink({
    directory: logDir,
    filename,
    interval: 'weekly',
    formatter: redactFormatter(formatter),
    bufferSize: 8192,
    flushInterval: 5000,
    nonBlocking,
  })));
};

export const isStandardOutputLevel = (level: LogLevel): boolean =>
  level === 'trace' || level === 'debug' || level === 'info' || level === 'warning';

const createConsoleSink = (
  destination: NodeJS.WriteStream,
  accepts: (level: LogLevel) => boolean = (): boolean => true,
): Sink => redactSink((record): void => {
  if (!accepts(record.level)) return;
  destination.write(redactFormatter(consoleFormatter)(record));
});

const silentSink: Sink = (): void => {};

let initialized = false;

export const initializeLogging = async (
  options: {
    console?: boolean;
    logDir?: string;
    serviceName?: 'twitch' | 'bot' | 'migration';
  } = {},
): Promise<void> => {
  if (initialized) return;

  const sinks: Record<string, Sink> = {
    stdout: options.console === false
      ? silentSink
      : createConsoleSink(process.stdout, isStandardOutputLevel),
    stderr: options.console === false
      ? silentSink
      : withFilter(createConsoleSink(process.stderr), 'error'),
    audit: createWeeklySink(
      options.serviceName ? `${options.serviceName}-chat-audit` : 'chat-audit',
      'jsonl',
      jsonFormatter,
      false,
      options.logDir,
    ),
  };

  const loggers: LoggerConfig<string, string>[] = [];
  const serviceName = options.serviceName ?? 'fishingfarm';

  sinks['service-human'] = createWeeklySink(
    serviceName, 'log', humanFormatter, true, options.logDir,
  );
  sinks['service-json'] = createWeeklySink(
    serviceName, 'jsonl', jsonFormatter, true, options.logDir,
  );

  for (const scope of logScopes) {
    const scopeSinks = ['service-human', 'service-json'];

    if (scope === 'system') {
      scopeSinks.push('stdout', 'stderr');
    } else {
      scopeSinks.push('stderr');
    }

    loggers.push({
      category: [APP_CATEGORY, scope],
      sinks: scopeSinks,
      lowestLevel: runtimeConfig.logs.levels[scope],
      parentSinks: 'override',
    });
  }

  loggers.push(
    {
      category: [APP_CATEGORY, 'chat-audit'],
      sinks: ['audit'],
      lowestLevel: 'info',
      parentSinks: 'override',
    },
    {
      category: [APP_CATEGORY, 'system', 'elysia'],
      lowestLevel: 'error',
    },
    {
      category: ['logtape', 'meta'],
      sinks: ['service-human', 'service-json', 'stderr'],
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
