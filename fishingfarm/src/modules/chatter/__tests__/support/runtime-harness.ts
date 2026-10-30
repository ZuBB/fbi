import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import { chatterConfig } from '../../chatter-config.js';
import { ChatterRuntime } from '../../chatter-runtime.js';
import type { TmiClient } from '../../chatter-types.js';

type PendingTimer = { callback: () => void; delayMs: number };

export type FakeTimers = {
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  pendingDelays(): number[];
  // Runs the pending timers with this delay, as if it had passed.
  run(delayMs: number): void;
};

export type RuntimeHarness = {
  runtime: ChatterRuntime;
  timers: FakeTimers;
};

export const WATCHDOG_DELAY_MS = chatterConfig.reconnectWatchdogMs;
export const RESTART_DELAY_MS = chatterConfig.restartDelayMs;
export const RESTART_MAX_DELAY_MS = chatterConfig.restartMaxDelayMs;

export const createFakeTimers = (): FakeTimers => {
  let nextId = 1;
  const pending = new Map<number, PendingTimer>();
  return {
    setTimeout: ((callback: () => void, delayMs = 0): number => {
      const id = nextId++;
      pending.set(id, { callback, delayMs });
      return id;
    }) as unknown as typeof globalThis.setTimeout,
    clearTimeout: ((id: number): void => {
      pending.delete(id);
    }) as unknown as typeof globalThis.clearTimeout,
    pendingDelays: (): number[] =>
      [...pending.values()].map((timer): number => timer.delayMs),
    // Timers the callbacks start wait for the next run.
    run: (delayMs: number): void => {
      const due = Array.from(pending).filter(
        ([, timer]): boolean => timer.delayMs === delayMs,
      );
      for (const [id, timer] of due) {
        pending.delete(id);
        timer.callback();
      }
    },
  };
};

const createScheduler = (): MessageScheduler =>
  ({
    onChange: (): (() => boolean) => (): boolean => true,
    millisecondsUntilNextAttempt: (): number => 0,
    claimNext: async (): Promise<null> => null,
  }) as unknown as MessageScheduler;

// A main-player runtime whose only real parts are the chatter modules.
export const createRuntimeHarness = (
  createClient: () => TmiClient,
): RuntimeHarness => {
  const logger = createNoopLogger();
  const timers = createFakeTimers();
  const runtime = new ChatterRuntime({
    login: 'gazdazubb',
    playerId: '@gazdazubb',
    readsChat: true,
    createClient,
    credentials: {
      ensure: async (): Promise<object> => ({}),
      refresh: async (): Promise<object> => ({}),
      markNeedsReauth: async (): Promise<void> => {},
      isReauthRequired: (): boolean => false,
    },
    queue: {
      add: async (): Promise<void> => {},
      close: async (): Promise<void> => {},
    } as never,
    scheduler: createScheduler(),
    logger,
    connectionLogger: logger,
    transcript: { write(): void {} } as never,
    now: (): number => 1000,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setInterval: (() => 1) as unknown as typeof globalThis.setInterval,
    clearInterval: (): void => {},
  });
  return { runtime, timers };
};
