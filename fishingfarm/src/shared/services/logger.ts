export const createLogger = (scope: string) => {
  const format = (level: 'info' | 'warn' | 'error', message: string, meta?: unknown) => {
    const prefix = `[${new Date().toISOString()}] [${scope}] [${level.toUpperCase()}]`;

    if (meta === undefined) {
      return [prefix, message] as const;
    }

    return [prefix, message, meta] as const;
  };

  return {
    info(message: string, meta?: unknown) {
      console.info(...format('info', message, meta));
    },
    warn(message: string, meta?: unknown) {
      console.warn(...format('warn', message, meta));
    },
    error(message: string, meta?: unknown) {
      console.error(...format('error', message, meta));
    },
  };
};

export type LoggerInstance = ReturnType<typeof createLogger>;
