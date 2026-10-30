import type { Logger } from '../../../shared/index.js';
import type { TmiClient } from '../chatter-types.js';
import type { ChatterConnectionController } from './chatter-connection-controller.js';

type RecoveryOptions = {
  connection: ChatterConnectionController;
  createClient(): TmiClient;
  // Disposes the client's listeners and closes it for good.
  retireClient(client: TmiClient): void;
  logger: Logger;
  connectionLogger: Logger;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  watchdogMs: number;
  // The first retry delay after a failed start; each further one doubles it.
  restartDelayMs: number;
  restartMaxDelayMs: number;
};

const RECOVERING_VALUE = 'recovering';
const RESTART_BACKOFF_FACTOR = 2;

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

// Recovery always replaces the client instead of calling client.reconnect():
// under Bun an in-place reconnect of an open socket schedules two reconnect
// timers, and the second connect() orphans the socket of the first. Only this
// controller creates clients, and it retires the previous one first.
export class ChatterRecoveryController {
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private episode = 0;
  // The client from the last start, until it joins the channel.
  private startingClient: TmiClient | null = null;
  private pendingRecovery: Promise<void> | null = null;
  // Starts that failed since a client last joined the channel.
  private failedStarts = 0;

  constructor(private readonly options: RecoveryOptions) {}

  // Replaces the client on the next microtask, once the library has finished
  // the event that reported the failure; requests made meanwhile join it.
  // While a new client is starting, only its own failures and a refreshed
  // credential (replaceImmediately) replace it, and the watchdog bounds it.
  recover = (reason: string, replaceImmediately = false): Promise<void> => {
    if (this.options.connection.isHalted()) return Promise.resolve();
    if (this.pendingRecovery) return this.pendingRecovery;
    if (!replaceImmediately && this.isReplacing()) return Promise.resolve();
    const client = this.options.connection.getClient();
    this.pendingRecovery = Promise.resolve().then((): void => {
      this.pendingRecovery = null;
      // The watchdog or a fresh start may have replaced it meanwhile.
      if (this.options.connection.getClient() !== client) return;
      this.replaceClient(reason);
    });
    return this.pendingRecovery;
  };

  startClient = (reason: string): void => {
    if (this.options.connection.isHalted()) return;
    this.clearWatchdog();
    this.clearRetry();
    this.retireCurrentClient();
    try {
      const next = this.options.createClient();
      this.options.connection.setClient(next);
      this.startingClient = next;
      next.connect();
    } catch (error) {
      this.failStart(getErrorMessage(error));
      return;
    }
    if (!this.options.connection.isReady()) this.armWatchdog(reason);
  };

  armWatchdog = (reason: string): void => {
    if (this.options.connection.isHalted() || this.watchdog) return;
    this.options.connection.setRecovery(reason);
    const capturedEpisode = ++this.episode;
    this.watchdog = this.options.setTimeout((): void => {
      this.watchdog = null;
      if (
        !this.options.connection.isReady() &&
        capturedEpisode === this.episode
      ) {
        this.replaceClient(`Twitch IRC recovery deadline exceeded: ${reason}`);
      }
    }, this.options.watchdogMs);
  };

  markReady = (): void => {
    this.episode++;
    this.startingClient = null;
    this.failedStarts = 0;
    this.clearWatchdog();
    this.clearRetry();
  };

  stop(): void {
    this.episode++;
    this.startingClient = null;
    this.failedStarts = 0;
    this.clearWatchdog();
    this.clearRetry();
  }

  private isReplacing(): boolean {
    return this.retryTimer !== null || this.isStarting();
  }

  private isStarting(): boolean {
    const client = this.options.connection.getClient();
    return client !== null && client === this.startingClient;
  }

  // A client that never joined failed to start, so the next one waits for
  // the restart delay instead of reconnecting in a tight loop.
  private replaceClient(reason: string): void {
    if (this.options.connection.isHalted()) return;
    this.options.connection.markNotJoined();
    this.options.connection.transition(RECOVERING_VALUE);
    if (this.isStarting()) {
      this.failStart(reason);
      return;
    }
    this.options.connectionLogger.warn('Restarting Twitch IRC client', {
      reason,
    });
    this.startClient(reason);
  }

  private failStart(reason: string): void {
    this.failedStarts++;
    this.clearWatchdog();
    this.retireCurrentClient();
    this.options.connectionLogger.error(
      `Twitch IRC client restart failed: ${reason}`,
    );
    this.scheduleRetry(reason);
  }

  private retireCurrentClient(): void {
    const previous = this.options.connection.getClient();
    this.options.connection.setClient(null);
    this.startingClient = null;
    if (previous) this.options.retireClient(previous);
  }

  // Backs off while starts keep failing, such as with the network down.
  private getRetryDelayMs(): number {
    const { restartDelayMs, restartMaxDelayMs } = this.options;
    const doublings = Math.max(0, this.failedStarts - 1);
    return Math.min(
      restartDelayMs * RESTART_BACKOFF_FACTOR ** doublings,
      restartMaxDelayMs,
    );
  }

  private scheduleRetry(reason: string): void {
    if (this.options.connection.isHalted() || this.retryTimer) return;
    const delayMs = this.getRetryDelayMs();
    this.options.connectionLogger.warn(
      'Scheduling replacement Twitch IRC client retry',
      {
        reason,
        delayMs,
      },
    );
    this.retryTimer = this.options.setTimeout((): void => {
      this.retryTimer = null;
      void this.recover(reason, true);
    }, delayMs);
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
