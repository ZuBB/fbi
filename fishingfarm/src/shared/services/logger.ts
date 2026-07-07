const pad = (value: number, length = 2) => String(value).padStart(length, '0');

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

export const createLogger = (scope: string) => {
  const format = (level: 'info' | 'warn' | 'error', message: string, meta?: unknown) => {
    const prefix = `[${formatLocalTimestamp()}] [${scope}] [${level.toUpperCase()}]`;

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
