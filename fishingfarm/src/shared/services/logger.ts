import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { inspect } from 'node:util';

import { runtimeConfig } from '../config/runtime.js';

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

type LoggerConsole = Pick<typeof console, 'info' | 'warn' | 'error'>;

type CreateLoggerOptions = {
  console?: LoggerConsole | null;
  logDir?: string | null;
};

const failedFileScopes = new Set<string>();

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
    pad(date.getMonth() + 1),
    '-',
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

    return [prefix, message, meta] as const;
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
