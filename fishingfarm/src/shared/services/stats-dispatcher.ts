import type { LoggerInstance } from './logger.js';

type StatsDispatcherOptions<Field extends string> = {
  fields: readonly Field[];
  interval: number;
  logger: LoggerInstance;
};

export class StatsDispatcher<Field extends string> {
  private readonly counters: Record<Field, number>;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly options: StatsDispatcherOptions<Field>) {
    this.counters = options.fields.reduce(
      (counters, field): Record<Field, number> & { [x: string]: number; } => ({
        ...counters,
        [field]: 0,
      }),
      {} as Record<Field, number>,
    );
  }

  increment(field: Field): void {
    this.counters[field] += 1;
  }

  start(): void {
    this.timer = setInterval((): void => {
      this.logAndReset();
    }, this.options.interval);
  }

  stop(): void {
    if (!this.timer) {
      return;
    }

    clearInterval(this.timer);
    this.timer = null;
  }

  private logAndReset(): void {
    const stats = this.options.fields.map((field): string => `${field}: ${this.counters[field]}`);

    this.options.logger.info('Stats:', stats.join(', '));

    for (const field of this.options.fields) {
      this.counters[field] = 0;
    }
  }
}
