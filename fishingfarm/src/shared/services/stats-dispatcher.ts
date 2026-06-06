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
      (counters, field) => ({
        ...counters,
        [field]: 0,
      }),
      {} as Record<Field, number>,
    );
  }

  increment(field: Field) {
    this.counters[field] += 1;
  }

  start() {
    this.timer = setInterval(() => {
      this.logAndReset();
    }, this.options.interval);
  }

  stop() {
    if (!this.timer) {
      return;
    }

    clearInterval(this.timer);
    this.timer = null;
  }

  private logAndReset() {
    const stats = this.options.fields.map((field) => `${field}: ${this.counters[field]}`);

    this.options.logger.info('Stats:', stats.join(', '));

    for (const field of this.options.fields) {
      this.counters[field] = 0;
    }
  }
}
