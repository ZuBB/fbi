import type { Logger } from '../../../shared/index.js';
import type { ChatterConnectionState } from '../chatter-types.js';
import { calculateTimerGap } from './timer-gap.js';

type MonitorOptions = {
  intervalMs: number;
  warningMs: number;
  now(): number;
  performanceNow(): number;
  setInterval: typeof globalThis.setInterval;
  clearInterval: typeof globalThis.clearInterval;
  logger: Logger;
  getConnection(): { state: ChatterConnectionState; generation: number };
};

export class EventLoopDriftMonitor {
  private timer: ReturnType<typeof setInterval> | null = null;
  private expectedAt = 0;
  private previousWallAt = 0;

  constructor(private readonly options: MonitorOptions) {}

  start(): void {
    if (this.timer) return;
    this.expectedAt = this.options.performanceNow() + this.options.intervalMs;
    this.previousWallAt = this.options.now();
    this.timer = this.options.setInterval(
      (): void => this.inspect(),
      this.options.intervalMs,
    );
  }

  stop(): void {
    if (!this.timer) return;
    this.options.clearInterval(this.timer);
    this.timer = null;
  }

  private inspect(): void {
    const monotonicNow = this.options.performanceNow();
    const driftMs = Math.max(0, monotonicNow - this.expectedAt);
    const wallNow = this.options.now();
    const wallGapMs = calculateTimerGap(
      wallNow - this.previousWallAt,
      this.options.intervalMs,
    );
    this.expectedAt = monotonicNow + this.options.intervalMs;
    this.previousWallAt = wallNow;
    if (driftMs < this.options.warningMs && wallGapMs < this.options.warningMs)
      return;
    const connection = this.options.getConnection();
    this.options.logger.warn('Runtime timer gap detected', {
      driftMs: Math.round(driftMs),
      wallGapMs: Math.round(wallGapMs),
      connectionState: connection.state,
      generation: connection.generation,
    });
  }
}

export const createEventLoopDriftMonitor = (
  options: MonitorOptions,
): EventLoopDriftMonitor => new EventLoopDriftMonitor(options);
