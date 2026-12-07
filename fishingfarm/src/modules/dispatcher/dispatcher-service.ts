import { randomUUID } from 'node:crypto';

import type { AppDatabase, Player } from '../../infra/db/index.js';
import type { Commands } from '../../shared/protocol/commands/commands.js';
import type { DrillsSnapshot } from '../../shared/protocol/drills.js';
import type { Logger } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';
import { CommandSlot } from '../command-slot/command-slot.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { buildDrillsSnapshot } from './drills-snapshot.js';
import { PlayerControl } from './player-control.js';
import { PlayerDispatcher } from './player-dispatcher.js';

// Picks up changes written by the twitch process, such as delivery outcomes.
const SAFETY_TICK_MS = 2_000;
// Keeps a deadline that has just passed from becoming a busy loop.
const MIN_RESCHEDULE_MS = 50;
const STARTUP_STAGGER_MS = 5_000;

export type DispatcherServiceOptions = {
  bootId?: string;
  channel: string;
  db: AppDatabase;
  defaultReplyTimeoutMs: number;
  dryRun: boolean;
  logger: Logger;
  now?: () => Date;
  players: Player[];
  scheduler: MessageScheduler;
  skipCommandIds?: ReadonlySet<Commands>;
  // Replies already waiting in the queue must settle the slot before any decision.
  waitForBacklog?: () => Promise<void>;
};

export class DispatcherService implements ServiceLifecycle {
  readonly control: PlayerControl;
  private readonly slot: CommandSlot;
  private readonly dispatchers: PlayerDispatcher[] = [];
  private readonly now: () => Date;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;

  constructor(private readonly options: DispatcherServiceOptions) {
    this.now = options.now ?? ((): Date => new Date());
    this.slot = new CommandSlot({
      channel: options.channel,
      db: options.db,
      dryRun: options.dryRun,
      scheduler: options.scheduler,
      skipCommandIds: options.skipCommandIds,
    });
    this.control = new PlayerControl({
      db: options.db,
      now: this.now,
      resolve: (playerId?: string): PlayerDispatcher | null =>
        this.dispatchers.find(
          (dispatcher): boolean =>
            playerId === undefined || dispatcher.playerId === playerId,
        ) ?? null,
      snapshot: (): DrillsSnapshot =>
        buildDrillsSnapshot({
          db: options.db,
          dispatchers: this.dispatchers,
          paused: (playerId: string): boolean => this.paused(playerId),
          slot: this.slot,
        }),
      wake: (): void => this.wake(),
    });
  }

  async start(): Promise<void> {
    await this.prepare();
    this.stopped = false;
    this.wake();
  }

  // Everything before the first decision; tests then drive stepAll() directly.
  async prepare(): Promise<void> {
    const { db, logger } = this.options;
    const withdrawn = this.slot.withdrawUnsent();

    logger.info(`Dispatcher withdrew unsent commands: ${withdrawn}`);
    await this.options.waitForBacklog?.();

    const bootId = this.options.bootId ?? randomUUID();

    const bootedAt = this.now().getTime();

    for (const [index, player] of this.options.players.entries()) {
      this.dispatchers.push(
        new PlayerDispatcher({
          bootId,
          db,
          defaultReplyTimeoutMs: this.options.defaultReplyTimeoutMs,
          logger,
          now: this.now,
          paused: (): boolean => this.paused(player.id),
          playerId: player.id,
          slot: this.slot,
          // Players start a few seconds apart instead of all at once.
          startAt: new Date(bootedAt + index * STARTUP_STAGGER_MS),
        }),
      );
    }

    logger.info('Dispatcher prepared', {
      players: this.options.players.map((player) => player.login),
      dryRun: this.options.dryRun,
    });
  }

  async stop(): Promise<void> {
    this.stopped = true;

    if (this.timer) {
      clearTimeout(this.timer);
    }

    this.timer = null;
  }

  dispatcherFor(playerId: string): PlayerDispatcher | null {
    return (
      this.dispatchers.find(
        (dispatcher): boolean => dispatcher.playerId === playerId,
      ) ?? null
    );
  }

  // For the game coming back after an outage.
  recoverStartups(): void {
    for (const dispatcher of this.dispatchers) {
      if (dispatcher.recoverStartup()) {
        this.options.logger.info('Retrying startup after the game came back', {
          playerId: dispatcher.playerId,
        });
      }
    }

    this.wake();
  }

  // Called after the processor commits a message and after control requests.
  wake = (): void => this.schedule(0);

  // Steps every player once and returns the earliest time one wants to wake.
  stepAll(): Date | null {
    let next: Date | null = null;

    for (const dispatcher of this.dispatchers) {
      try {
        const wakeAt = dispatcher.step();

        if (wakeAt && (!next || wakeAt < next)) {
          next = wakeAt;
        }
      } catch (error) {
        this.options.logger.error('Dispatcher step failed', {
          playerId: dispatcher.playerId,
          error,
        });
      }
    }

    return next;
  }

  // Pauses that hold everyone, or only this player.
  private paused(playerId: string): boolean {
    return this.options.scheduler.getPauseState(playerId).length > 0;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) {
      return;
    }

    if (this.timer) {
      clearTimeout(this.timer);
    }

    this.timer = setTimeout((): void => this.run(), Math.max(0, delayMs));
  }

  private run(): void {
    this.timer = null;

    const next = this.stepAll();
    const untilNext = next
      ? next.getTime() - this.now().getTime()
      : SAFETY_TICK_MS;

    this.schedule(
      Math.max(MIN_RESCHEDULE_MS, Math.min(SAFETY_TICK_MS, untilNext)),
    );
  }
}
