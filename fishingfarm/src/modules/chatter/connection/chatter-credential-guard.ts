import type { AuthenticationError } from '@tmi.js/chat';

import { MILLISECONDS_PER_MINUTE } from '../../../shared/constants/time.js';
import type { Logger } from '../../../shared/index.js';
import type { ChatterConnectionController } from './chatter-connection-controller.js';

export type ChatterCredentials = {
  ensure(): Promise<unknown>;
  // Refreshes even when the stored expiry looks fine.
  refresh(): Promise<unknown>;
  markNeedsReauth(reason: string): Promise<void>;
  isReauthRequired(error: unknown): boolean;
};

type GuardOptions = {
  connection: ChatterConnectionController;
  credentials: ChatterCredentials;
  connectClient(): void;
  closeClient(): void;
  recover(reason: string, replaceImmediately?: boolean): Promise<void>;
  stopRecovery(): void;
  logger: Logger;
  now(): number;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  retryMs: number;
};

// A second login failure this soon after a forced refresh means the fresh
// token is refused too, so the account needs a new grant.
const LOGIN_FAILURE_WINDOW_MINUTES = 5;
const LOGIN_FAILURE_WINDOW_MS =
  LOGIN_FAILURE_WINDOW_MINUTES * MILLISECONDS_PER_MINUTE;

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

// Keeps chat from reconnecting with a credential Twitch has rejected. Chat is
// suspended until the credential works again, which a re-authorization fixes.
export class ChatterCredentialGuard {
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private lastForcedRefreshAt: number | null = null;
  private lastReportedReason: string | null = null;

  constructor(private readonly options: GuardOptions) {}

  async connectWhenReady(): Promise<void> {
    if (this.options.connection.isStopping()) return;
    try {
      await this.options.credentials.ensure();
    } catch (error) {
      this.waitForCredential(error);
      return;
    }
    if (this.options.connection.isSuspended()) {
      this.options.logger.info(
        'Twitch credential is usable again; reconnecting chat',
      );
    }
    this.lastReportedReason = null;
    this.options.connection.resume();
    this.options.connectClient();
  }

  // Returns true when it takes over from ordinary recovery.
  handleAuthenticationError = (error: AuthenticationError): boolean => {
    if (this.options.credentials.isReauthRequired(error)) {
      this.suspend(error);
      return true;
    }
    if (error.transient) return false;
    void this.recoverFromLoginFailure(error.message);
    return true;
  };

  stop(): void {
    if (this.retryTimer) this.options.clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private async recoverFromLoginFailure(reason: string): Promise<void> {
    const now = this.options.now();
    const previous = this.lastForcedRefreshAt;
    if (previous !== null && now - previous < LOGIN_FAILURE_WINDOW_MS) {
      const failure = `IRC login failed again after a token refresh: ${reason}`;
      await this.options.credentials.markNeedsReauth(failure);
      this.suspend(new Error(failure));
      return;
    }
    this.lastForcedRefreshAt = now;
    try {
      await this.options.credentials.refresh();
    } catch (error) {
      if (this.options.credentials.isReauthRequired(error)) {
        this.suspend(error);
        return;
      }
      // No new token was issued, so the next login failure is not "again".
      this.lastForcedRefreshAt = null;
    }
    await this.options.recover(reason, true);
  }

  private suspend(error: unknown): void {
    if (this.options.connection.isHalted()) return;
    this.options.connection.suspend();
    this.options.stopRecovery();
    this.options.closeClient();
    this.waitForCredential(error);
  }

  private waitForCredential(error: unknown): void {
    if (this.options.connection.isStopping() || this.retryTimer) return;
    if (!this.options.connection.isSuspended()) {
      this.options.connection.suspend();
    }
    this.report(error);
    this.retryTimer = this.options.setTimeout((): void => {
      this.retryTimer = null;
      void this.connectWhenReady();
    }, this.options.retryMs);
  }

  private report(error: unknown): void {
    const reason = describe(error);
    if (reason === this.lastReportedReason) return;
    this.lastReportedReason = reason;
    if (this.options.credentials.isReauthRequired(error)) {
      this.options.logger.error(
        `Twitch chat suspended: ${reason}. It reconnects once the account is re-authorized.`,
      );
      return;
    }
    this.options.logger.warn(
      `Twitch credential unavailable: ${reason}; retrying every ${this.options.retryMs}ms`,
    );
  }
}
