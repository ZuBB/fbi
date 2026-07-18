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

export const logScopes = [
  'system',
  'network',
  'auth',
  'scheduler',
  'decider',
  'processor',
] as const;

export type LogScope = (typeof logScopes)[number];
export type { Logger };

const APP_CATEGORY = 'fishingfarm';
const WARSAW_TIME_ZONE = 'Europe/Warsaw';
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
const warsawParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: WARSAW_TIME_ZONE,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const monthCodes = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const getWarsawParts = (date: Date): Record<string, string> => Object.fromEntries(
  warsawParts.formatToParts(date).map((part) => [part.type, part.value]),
);
const formatWarsawTimestamp = (date: Date): string => {
  const parts = getWarsawParts(date);
  return `${monthCodes[Number(parts.month) - 1]}${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${String(date.getMilliseconds()).padStart(3, '0')}`;
};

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
  const wrapped = (record: LogRecord): void => sink({
    ...record,
    properties: normalizeValue(record.properties) as Record<string, unknown>,
  });
  const disposable = sink as Sink & Partial<Disposable & AsyncDisposable>;
  if (disposable[Symbol.dispose]) wrapped[Symbol.dispose] = (): void => disposable[Symbol.dispose]?.();
  if (disposable[Symbol.asyncDispose]) {
    wrapped[Symbol.asyncDispose] = async (): Promise<void> => disposable[Symbol.asyncDispose]?.();
  }
  return wrapped;
};

const isoWeek = (date: Date): { week: number; year: number } => {
  const parts = getWarsawParts(date);
  const value = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  const day = value.getUTCDay() || 7;
  value.setUTCDate(value.getUTCDate() + 4 - day);
  const year = value.getUTCFullYear();
  const start = new Date(Date.UTC(year, 0, 1));
  return { year, week: Math.ceil((((value.getTime() - start.getTime()) / 86_400_000) + 1) / 7) };
};

const weeklyFilename = (scope: string, extension: 'log' | 'jsonl') => (date: Date): string => {
  const { year, week } = isoWeek(date);
  return `${scope}-${year}-W${String(week).padStart(2, '0')}.${extension}`;
};

const createWeeklySink = (
  scope: string,
  extension: 'log' | 'jsonl',
  formatter: TextFormatter,
  nonBlocking: boolean,
  logDir = runtimeConfig.logs.dir,
): Sink => redactSink(withSafeProperties(getTimeRotatingFileSink({
  directory: logDir,
  filename: weeklyFilename(scope, extension),
  interval: 'weekly',
  formatter: redactFormatter(formatter),
  bufferSize: 8192,
  flushInterval: 5000,
  nonBlocking,
})));

const createConsoleSink = (destination: NodeJS.WriteStream): Sink => redactSink((record): void => {
  destination.write(redactFormatter(consoleFormatter)(record));
});

let initialized = false;

export const initializeLogging = async (options: { logDir?: string } = {}): Promise<void> => {
  if (initialized) return;

  const sinks: Record<string, Sink> = {
    stdout: createConsoleSink(process.stdout),
    stderr: withFilter(createConsoleSink(process.stderr), 'error'),
    audit: createWeeklySink('chat-audit', 'jsonl', jsonFormatter, false, options.logDir),
  };
  const loggers: LoggerConfig<string, string>[] = [];

  for (const scope of logScopes) {
    const humanSink = `${scope}-human`;
    const jsonSink = `${scope}-json`;
    sinks[humanSink] = createWeeklySink(scope, 'log', humanFormatter, true, options.logDir);
    sinks[jsonSink] = createWeeklySink(scope, 'jsonl', jsonFormatter, true, options.logDir);
    const scopeSinks = [humanSink, jsonSink];
    if (scope === 'system') scopeSinks.push('stdout', 'stderr');
    else scopeSinks.push('stderr');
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
      sinks: ['system-human', 'system-json', 'stderr'],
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
