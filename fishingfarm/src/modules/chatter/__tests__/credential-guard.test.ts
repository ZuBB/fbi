import { describe, expect, test } from 'bun:test';

import { AuthenticationError } from '@tmi.js/chat';

import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import {
  isReauthRequired,
  TwitchReauthRequiredError,
} from '../../token-manager/twitch-token-errors.js';
import { createChatterConnectionController } from '../connection/chatter-connection-controller.js';
import { ChatterCredentialGuard } from '../connection/chatter-credential-guard.js';

type Harness = {
  guard: ChatterCredentialGuard;
  connection: ReturnType<typeof createChatterConnectionController>;
  events: string[];
  runTimer(): void;
  advance(ms: number): void;
  setEnsure(result: () => Promise<unknown>): void;
  setRefresh(result: () => Promise<unknown>): void;
};

const reauthError = (): TwitchReauthRequiredError =>
  new TwitchReauthRequiredError('gazdazubb', 'Invalid refresh token');

const loginFailed = (): AuthenticationError =>
  new AuthenticationError('Login authentication failed', false);

const succeed = async (): Promise<unknown> => ({});

const createHarness = (): Harness => {
  let nowMs = 0;
  let timer: (() => void) | null = null;
  let ensure = succeed;
  let refresh = succeed;
  const events: string[] = [];
  const logger = createNoopLogger();
  const connection = createChatterConnectionController({
    now: (): number => nowMs,
    logger,
  });
  const guard = new ChatterCredentialGuard({
    connection,
    credentials: {
      ensure: (): Promise<unknown> => ensure(),
      refresh: async (): Promise<unknown> => {
        events.push('refresh');
        return refresh();
      },
      markNeedsReauth: async (reason: string): Promise<void> => {
        events.push(`needs-reauth: ${reason}`);
      },
      isReauthRequired,
    },
    connectClient: (): void => {
      events.push('connect');
    },
    closeClient: (): void => {
      events.push('close');
    },
    recover: async (reason: string, replace?: boolean): Promise<void> => {
      events.push(`recover: ${reason} replace=${String(replace)}`);
    },
    stopRecovery: (): void => {
      events.push('stop-recovery');
    },
    logger,
    now: (): number => nowMs,
    setTimeout: ((callback: () => void) => {
      timer = callback;
      return 1;
    }) as unknown as typeof globalThis.setTimeout,
    clearTimeout: (): void => {
      timer = null;
    },
    retryMs: 60_000,
  });
  return {
    guard,
    connection,
    events,
    runTimer: (): void => {
      const callback = timer;
      timer = null;
      callback?.();
    },
    advance: (ms: number): void => {
      nowMs += ms;
    },
    setEnsure: (result): void => {
      ensure = result;
    },
    setRefresh: (result): void => {
      refresh = result;
    },
  };
};

describe('ChatterCredentialGuard', () => {
  test('waits for re-authorization instead of connecting, then connects', async () => {
    const harness = createHarness();
    harness.setEnsure(async (): Promise<unknown> => {
      throw reauthError();
    });

    await harness.guard.connectWhenReady();

    expect(harness.events).toEqual([]);
    expect(harness.connection.isSuspended()).toBe(true);

    harness.setEnsure(succeed);
    harness.runTimer();
    await Bun.sleep(0);

    expect(harness.events).toEqual(['connect']);
    expect(harness.connection.isSuspended()).toBe(false);
  });

  test('forces a refresh after a login failure, then replaces the client', async () => {
    const harness = createHarness();

    expect(harness.guard.handleAuthenticationError(loginFailed())).toBe(true);
    await Bun.sleep(0);

    expect(harness.events).toEqual([
      'refresh',
      'recover: Login authentication failed replace=true',
    ]);
  });

  test('suspends chat when the forced refresh needs re-authorization', async () => {
    const harness = createHarness();
    harness.setRefresh(async (): Promise<unknown> => {
      throw reauthError();
    });

    harness.guard.handleAuthenticationError(loginFailed());
    await Bun.sleep(0);

    expect(harness.events).toEqual(['refresh', 'stop-recovery', 'close']);
    expect(harness.connection.isSuspended()).toBe(true);
  });

  test('a second login failure right after a refresh needs re-authorization', async () => {
    const harness = createHarness();
    harness.guard.handleAuthenticationError(loginFailed());
    await Bun.sleep(0);
    harness.advance(60_000);

    harness.guard.handleAuthenticationError(loginFailed());
    await Bun.sleep(0);

    expect(harness.events.slice(2)).toEqual([
      'needs-reauth: IRC login failed again after a token refresh: Login authentication failed',
      'stop-recovery',
      'close',
    ]);
  });

  test('a refresh that failed on the network does not count as a refresh', async () => {
    const harness = createHarness();
    harness.setRefresh(async (): Promise<unknown> => {
      throw new Error('Unable to connect');
    });
    harness.guard.handleAuthenticationError(loginFailed());
    await Bun.sleep(0);
    harness.setRefresh(succeed);

    harness.guard.handleAuthenticationError(loginFailed());
    await Bun.sleep(0);

    expect(harness.events).toEqual([
      'refresh',
      'recover: Login authentication failed replace=true',
      'refresh',
      'recover: Login authentication failed replace=true',
    ]);
  });

  test('leaves transient authentication errors to ordinary recovery', () => {
    const harness = createHarness();

    expect(
      harness.guard.handleAuthenticationError(
        new AuthenticationError('IRC authentication timeout exceeded', true),
      ),
    ).toBe(false);
    expect(harness.events).toEqual([]);
  });
});
