import type { LoggerInstance } from '../services/logger.js';

export const createNoopLogger = (): LoggerInstance => ({
  trace(): void {},
  debug(): void {},
  info(): void {},
  warn(): void {},
  error(): void {},
  fatal(): void {},
  flush: (): Promise<void> => Promise.resolve(),
});
