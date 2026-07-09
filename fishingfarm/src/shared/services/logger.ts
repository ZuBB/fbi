import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { inspect } from 'node:util';

import { runtimeConfig } from '../config/runtime.js';

const pad = (value: number, length = 2) => String(value).padStart(length, '0');
const monthCodes = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

type LoggerConsole = Pick<typeof console, 'info' | 'warn' | 'error'>;

type CreateLoggerOptions = {
  console?: LoggerConsole | null;
  logDir?: string | null;
};

const failedFileScopes = new Set<string>();
const isoTimestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

const sanitizeScope = (scope: string) => {
  const sanitized = scope.replace(/[^a-zA-Z0-9._-]+/g, '-');

  return sanitized || 'app';
};

const formatFileLine = (parts: readonly [string, string] | readonly [string, string, unknown]) => {
  const [prefix, message, meta] = parts;

  if (meta === undefined) {
    return `${prefix} ${message}`;
  }

  return `${prefix} ${message} ${inspect(meta, {
    colors: false,
    compact: true,
    depth: null,
  })}`;
};

export const formatLocalTimestamp = (date = new Date()) => {
  return [
    monthCodes[date.getMonth()],
    pad(date.getDate()),
    'T',
    pad(date.getHours()),
    ':',
    pad(date.getMinutes()),
    ':',
    pad(date.getSeconds()),
    '.',
    pad(date.getMilliseconds(), 3),
  ].join('');
};

const formatIsoTimestampString = (value: string) => {
  if (!isoTimestampPattern.test(value)) {
    return value;
  }

  const date = new Date(value);

  return Number.isFinite(date.getTime()) ? formatLocalTimestamp(date) : value;
};

const isPlainObject = (value: object) => Object.getPrototypeOf(value) === Object.prototype;

const formatLogMeta = (value: unknown, seen = new WeakSet<object>()): unknown => {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? formatLocalTimestamp(value) : value;
  }

  if (typeof value === 'string') {
    return formatIsoTimestampString(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => formatLogMeta(item, seen));
  }

  if (typeof value !== 'object' || value === null || !isPlainObject(value)) {
    return value;
  }

  if (seen.has(value)) {
    return '[Circular]';
  }

  seen.add(value);
  const formattedValue = Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, formatLogMeta(item, seen)]),
  );
  seen.delete(value);

  return formattedValue;
};

export const formatLocalHourKey = (date = new Date()) => {
  return [
    monthCodes[date.getMonth()],
    pad(date.getDate()),
    'T',
    pad(date.getHours()),
  ].join('');
};

export const createLogger = (scope: string, options: CreateLoggerOptions = {}) => {
  const logDir = options.logDir === undefined
    ? path.join(runtimeConfig.logs.dir, 'runtime')
    : options.logDir;
  const loggerConsole = options.console === undefined ? console : options.console;
  const filePath = (() => {
    if (logDir === null) {
      return null;
    }

    try {
      mkdirSync(logDir, { recursive: true });
      return path.join(logDir, `${sanitizeScope(scope)}.log`);
    } catch (error) {
      if (!failedFileScopes.has(scope)) {
        failedFileScopes.add(scope);
        console.error('[LOGGER] Failed to initialize log file', { scope, logDir, error });
      }

      return null;
    }
  })();

  const format = (level: 'info' | 'warn' | 'error', message: string, meta?: unknown) => {
    const prefix = `[${formatLocalTimestamp()}] [${scope}] [${level.toUpperCase()}]`;

    if (meta === undefined) {
      return [prefix, message] as const;
    }

    return [prefix, message, formatLogMeta(meta)] as const;
  };

  const writeLogFile = (
    parts: readonly [string, string] | readonly [string, string, unknown],
  ) => {
    if (!filePath) {
      return;
    }

    try {
      appendFileSync(filePath, `${formatFileLine(parts)}\n`);
    } catch (error) {
      if (!failedFileScopes.has(scope)) {
        failedFileScopes.add(scope);
        console.error('[LOGGER] Failed to write log file', { scope, filePath, error });
      }
    }
  };

  return {
    info(message: string, meta?: unknown) {
      const parts = format('info', message, meta);

      loggerConsole?.info(...parts);
      writeLogFile(parts);
    },
    warn(message: string, meta?: unknown) {
      const parts = format('warn', message, meta);

      loggerConsole?.warn(...parts);
      writeLogFile(parts);
    },
    error(message: string, meta?: unknown) {
      const parts = format('error', message, meta);

      loggerConsole?.error(...parts);
      writeLogFile(parts);
    },
  };
};

export type LoggerInstance = ReturnType<typeof createLogger>;
