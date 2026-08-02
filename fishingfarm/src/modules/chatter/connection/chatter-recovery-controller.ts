import type { Logger } from '../../../shared/index.js';
import type { TmiClient } from '../chatter-types.js';
import type { ChatterConnectionController } from './chatter-connection-controller.js';

const RECOVERING_VALUE = 'recovering';
const READY_VALUE = 'ready';

type RecoveryOptions = {
  connection: ChatterConnectionController;
  createClient(): TmiClient;
  disposeClient(client: TmiClient): void;
  logger: Logger;
  connectionLogger: Logger;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  watchdogMs: number;
  restartDelayMs: number;
};

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export class ChatterRecoveryController {
  private recoveryPromise: Promise<void> | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private episode = 0;

  constructor(private readonly options: RecoveryOptions) {}

  recover = (reason: string, replaceImmediately = false): Promise<void> => {
    if (this.options.connection.isStopping()) return Promise.resolve();
    if (this.recoveryPromise) return this.recoveryPromise;
    this.options.connection.transition(RECOVERING_VALUE);
    this.recoveryPromise = this.runRecovery(reason, replaceImmediately).finally(
      (): void => {
        this.recoveryPromise = null;
      },
    );
    return this.recoveryPromise;
  };

  armWatchdog = (reason: string): void => {
    if (this.options.connection.isStopping() || this.watchdog) return;
    this.options.connection.setRecovery(reason);
    const capturedEpisode = ++this.episode;
    this.watchdog = this.options.setTimeout((): void => {
      this.watchdog = null;
      if (
        !this.options.connection.isReady() &&
        capturedEpisode === this.episode
      ) {
        this.recoveryPromise = null;
        void this.replaceClient(
          `Twitch IRC recovery deadline exceeded: ${reason}`,
        );
      }
    }, this.options.watchdogMs);
  };

  markReady = (): void => {
    this.episode++;
    this.clearWatchdog();
    this.clearRetry();
  };

  stop(): void {
    this.episode++;
    this.clearWatchdog();
    this.clearRetry();
    this.recoveryPromise = null;
  }

  private async runRecovery(
    reason: string,
    replaceImmediately: boolean,
  ): Promise<void> {
    const client = this.options.connection.getClient();
    try {
      if (!client || replaceImmediately)
        return await this.replaceClient(reason);
      await client.reconnect(reason);
      await client.waitUntilReady();
      if (!this.options.connection.isActive(client)) return;
      if (!this.options.connection.getSnapshot().joinedExpectedChannel) {
        throw new Error(
          'Transport became ready without joining the expected channel',
        );
      }
      this.options.connection.setGeneration(client.connectionStatus.generation);
      this.options.connection.transition(READY_VALUE);
    } catch (error) {
      if (!this.options.connection.isStopping())
        await this.replaceClient(getErrorMessage(error));
    }
  }

  private async replaceClient(reason: string): Promise<void> {
    if (this.options.connection.isStopping()) return;
    this.clearWatchdog();
    this.options.connection.markNotJoined();
    this.options.connection.transition(RECOVERING_VALUE);
    this.options.connectionLogger.warn('Restarting Twitch IRC client', {
      reason,
    });
    this.closePreviousClient();
    const next = this.options.createClient();
    this.options.connection.setClient(next);
    try {
      next.connect();
      await next.waitUntilReady();
    } catch (error) {
      if (this.options.connection.getClient() === next)
        this.options.connection.setClient(null);
      this.options.connectionLogger.error(
        `Twitch IRC client restart failed: ${getErrorMessage(error)}`,
      );
      this.scheduleRetry(getErrorMessage(error));
    }
  }

  private closePreviousClient(): void {
    const previous = this.options.connection.getClient();
    this.options.connection.setClient(null);
    if (!previous) return;
    this.options.disposeClient(previous);
    previous.close();
  }

  private scheduleRetry(reason: string): void {
    if (this.options.connection.isStopping() || this.retryTimer) return;
    this.options.connectionLogger.warn(
      'Scheduling replacement Twitch IRC client retry',
      {
        reason,
        delayMs: this.options.restartDelayMs,
      },
    );
    this.retryTimer = this.options.setTimeout((): void => {
      this.retryTimer = null;
      void this.recover(reason, true);
    }, this.options.restartDelayMs);
  }

  private clearWatchdog(): void {
    if (!this.watchdog) return;
    this.options.clearTimeout(this.watchdog);
    this.watchdog = null;
  }

  private clearRetry(): void {
    if (!this.retryTimer) return;
    this.options.clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }
}

export const createChatterRecoveryController = (
  options: RecoveryOptions,
): ChatterRecoveryController => new ChatterRecoveryController(options);
