import { closeSync, mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import { inspect } from 'node:util';
import { Logger, type ILogObjMeta, type ISettings, type LogFormatter } from 'tslog';
import { workerTransport } from 'tslog/transports/worker';
import { runtimeConfig } from '../config/runtime.js';
import { formatLocalTimestamp } from '../utils/local-time.js';

export const logScopes = [
  'system',
  'network',
  'auth',
  'scheduler',
  'decider',
  'processor',
] as const;

type LogScope = (typeof logScopes)[number];
type LogFields = Record<string, unknown>;

export interface LoggerInstance {
  trace(fields: LogFields, message?: string): void;
  trace(message: string): void;
  debug(fields: LogFields, message?: string): void;
  debug(message: string): void;
  info(fields: LogFields, message?: string): void;
  info(message: string): void;
  warn(fields: LogFields, message?: string): void;
  warn(message: string): void;
  error(error: Error, message?: string): void;
  error(fields: LogFields, message?: string): void;
  error(message: string): void;
  fatal(error: Error, message?: string): void;
  fatal(fields: LogFields, message?: string): void;
  fatal(message: string): void;
  flush(): Promise<void>;
}

type CreateLoggerOptions = {
  logDir?: string;
  stderr?: boolean;
  stdout?: boolean;
};

type LogMethod = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';

const serializeLogValue = (value: unknown, seen = new WeakSet<object>()): unknown => {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';

  seen.add(value);

  if (value instanceof Error) {
    const error = value as Error & { code?: unknown };
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
      ...(error.cause === undefined ? {} : { cause: serializeLogValue(error.cause, seen) }),
      ...(error.code === undefined ? {} : { code: error.code }),
    };
  }

  if (Array.isArray(value)) {
    return value.map((item): unknown => serializeLogValue(item, seen));
  }

  if (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]): [string, unknown] => {
        return [key, serializeLogValue(item, seen)];
      }),
    );
  }

  return value;
};

const serializeLogFields = (fields: LogFields): LogFields => serializeLogValue(fields) as LogFields;

class ApplicationLogger implements LoggerInstance {
  constructor(private readonly logger: Logger<LogFields>) {}

  private write(level: LogMethod, value: LogFields | Error | string, message?: string): void {
    if (typeof value === 'string') {
      this.logger[level](value);
      return;
    }

    if (value instanceof Error) {
      this.logger[level]({
        error: serializeLogValue(value),
        message: message ?? value.message,
      });
      return;
    }

    this.logger[level]({
      ...serializeLogFields(value),
      ...(message === undefined ? {} : { message }),
    });
  }

  trace(value: LogFields | string, message?: string): void { this.write('trace', value, message); }
  debug(value: LogFields | string, message?: string): void { this.write('debug', value, message); }
  info(value: LogFields | string, message?: string): void { this.write('info', value, message); }
  warn(value: LogFields | string, message?: string): void { this.write('warn', value, message); }
  error(value: LogFields | Error | string, message?: string): void { this.write('error', value, message); }
  fatal(value: LogFields | Error | string, message?: string): void { this.write('fatal', value, message); }
  async flush(): Promise<void> { await this.logger.flush(); }
}

const loggerRegistry = new Map<LogScope, ApplicationLogger>();
let auditLogger: ApplicationLogger | null = null;

const maskSettings = {
  caseInsensitive: true,
  keys: [
    'access_token',
    'accessToken',
    'authorization',
    'api_key',
    'apiKey',
    'client_secret',
    'clientSecret',
    'cookie',
    'credential',
    'credentials',
    'pass',
    'password',
    'refresh_token',
    'refreshToken',
    'secret',
    'token',
  ],
  regex: [/\bPASS\s+\S+/gi],
};

const assertWritableFile = (filePath: string): void => {
  mkdirSync(path.dirname(filePath), { recursive: true });
  closeSync(openSync(filePath, 'a'));
};

const getMessage = (record: LogFields): string => {
  return typeof record.message === 'string' ? record.message : '';
};

const ansi = {
  reset: '\u001B[0m',
  time: '\u001B[90m',
  scope: '\u001B[36m',
  levels: {
    SILLY: '\u001B[90m',
    TRACE: '\u001B[90m',
    DEBUG: '\u001B[34m',
    INFO: '\u001B[32m',
    WARN: '\u001B[33m',
    ERROR: '\u001B[31m',
    FATAL: '\u001B[1;31m',
  } as Record<string, string>,
};

const colorize = (color: string, value: string): string => `${color}${value}${ansi.reset}`;

const humanFormat: LogFormatter<LogFields> = (
  record: LogFields & ILogObjMeta,
  settings: ISettings<LogFields>,
): string => {
  const meta = record[settings.meta.property];
  const scope = typeof record.scope === 'string' ? record.scope : meta.name ?? 'system';
  const message = getMessage(record);
  const fields = Object.fromEntries(
    Object.entries(record).filter(([key]) => {
      return key !== settings.meta.property && key !== 'message' && key !== 'scope';
    }),
  );
  const suffix = Object.keys(fields).length === 0
    ? ''
    : ` ${inspect(fields, { colors: false, compact: true, depth: null })}`;

  return `[${formatLocalTimestamp(meta.date)}] [${scope}] [${meta.logLevelName}] ${message}${suffix}`;
};

const consoleFormat: LogFormatter<LogFields> = (
  record: LogFields & ILogObjMeta,
  settings: ISettings<LogFields>,
): string => {
  const meta = record[settings.meta.property];
  const scope = typeof record.scope === 'string' ? record.scope : meta.name ?? 'system';
  const time = colorize(ansi.time, `[${formatLocalTimestamp(meta.date)}]`);
  const coloredScope = colorize(ansi.scope, `[${scope}]`);
  const level = `[${meta.logLevelName}]`;
  const coloredLevel = colorize(ansi.levels[meta.logLevelName] ?? ansi.reset, level);
  return `${time} ${coloredScope} ${coloredLevel} ${getMessage(record)}`;
};

const attachFileTransports = (
  logger: Logger<LogFields>,
  scope: LogScope,
  logDir: string,
): void => {
  const humanPath = path.join(logDir, `${scope}.log`);
  const jsonPath = path.join(logDir, `${scope}.jsonl`);
  assertWritableFile(humanPath);
  assertWritableFile(jsonPath);
  logger.attachTransport(workerTransport({
    destination: 'file',
    path: humanPath,
    format: humanFormat,
    minLevel: runtimeConfig.logs.levels[scope],
    name: `${scope}-human`,
  }));
  logger.attachTransport(workerTransport({
    destination: 'file',
    path: jsonPath,
    format: 'json',
    minLevel: runtimeConfig.logs.levels[scope],
    name: `${scope}-json`,
  }));
};

const buildScopeLogger = (scope: LogScope, options: CreateLoggerOptions): ApplicationLogger => {
  const logger = new Logger<LogFields>({
    type: 'hidden',
    name: scope,
    minLevel: runtimeConfig.logs.levels[scope],
    bindings: { scope },
    json: { time: 'iso', numericLevel: false },
    mask: maskSettings,
    stack: { capture: 'auto' },
    strictConfig: true,
  });
  const logDir = options.logDir ?? runtimeConfig.logs.dir;
  attachFileTransports(logger, scope, logDir);

  const stdout = options.stdout ?? scope === 'system';
  const stderr = options.stderr ?? scope !== 'system';

  if (stdout) {
    logger.attachTransport(workerTransport({
      destination: 'stdout', format: consoleFormat, minLevel: 'INFO', name: `${scope}-stdout`,
    }));
  }

  if (stderr) {
    logger.attachTransport(workerTransport({
      destination: 'stderr', format: consoleFormat, minLevel: 'ERROR', name: `${scope}-stderr`,
    }));
  }

  return new ApplicationLogger(logger);
};

export const createLogger = (
  scope: LogScope,
  options: CreateLoggerOptions = {},
): LoggerInstance => {
  if (options.logDir || options.stderr !== undefined || options.stdout !== undefined) {
    return buildScopeLogger(scope, options);
  }

  const existing = loggerRegistry.get(scope);
  if (existing) return existing;
  const logger = buildScopeLogger(scope, options);
  loggerRegistry.set(scope, logger);
  return logger;
};

export const createChatAuditLogger = (options: { logDir?: string } = {}): LoggerInstance => {
  if (auditLogger && !options.logDir) return auditLogger;
  const logDir = options.logDir ?? runtimeConfig.logs.dir;
  const filePath = path.join(logDir, 'chat-audit.jsonl');
  assertWritableFile(filePath);
  const logger = new Logger<LogFields>({
    type: 'hidden',
    name: 'chat-audit',
    minLevel: 'INFO',
    bindings: { scope: 'chat-audit' },
    json: { time: 'iso', numericLevel: false },
    mask: maskSettings,
    stack: { capture: 'off' },
    strictConfig: true,
  });
  logger.attachTransport(workerTransport({
    destination: 'file', path: filePath, format: 'json', minLevel: 'INFO', name: 'chat-audit',
  }));
  const applicationLogger = new ApplicationLogger(logger);
  if (!options.logDir) auditLogger = applicationLogger;
  return applicationLogger;
};

export const flushLoggers = async (): Promise<void> => {
  await Promise.all([
    ...[...loggerRegistry.values()].map((logger): Promise<void> => logger.flush()),
    ...(auditLogger ? [auditLogger.flush()] : []),
  ]);
};
