import { eq } from 'drizzle-orm';

import {
  PlayersRepository,
  type AppDatabase,
  type Player,
  type PlayerRegistration,
} from '../../../../infra/db/index.js';
import {
  commandExecutions,
  outgoingCommands,
} from '../../../../infra/db/schema.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { createRawMessageProcessor } from '../../../processor/testing/raw-message-processor.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { DispatcherService } from '../../dispatcher-service.js';
import type { StartupState } from '../../lifecycle.js';
import type { PlayerDispatcher } from '../../player-dispatcher.js';
import type { Run } from '../../run.types.js';
import { FakeGame, type GamePlayer } from './fake-game.js';

export const START = Date.parse('2026-10-19T10:00:07.000Z');
const TICK_MS = 1_000;
const DROPPED_ERROR = 'Twitch never confirmed the message';

export type SimulatedPlayer = PlayerRegistration & {
  id: string;
  game?: Partial<GamePlayer>;
};

type Sent = { at: number; playerId: string | null; text: string };

// Drives the real processor, outbox, slot, and dispatcher against a fake game
// on a fake clock: game replies, then one dispatcher step, then one send.
export class Simulation {
  readonly game = new FakeGame();
  readonly sent: Sent[] = [];
  // Messages Twitch swallowed: claimed, never confirmed, never delivered.
  readonly dropped: Sent[] = [];
  private readonly dropping = new Set<string>();
  service!: DispatcherService;
  private readonly processRaw;
  private readonly loginById = new Map<string, string>();

  private constructor(
    readonly db: AppDatabase,
    readonly scheduler: MessageScheduler,
    private readonly clock: { ms: number },
    private readonly players: Player[],
  ) {
    this.processRaw = createRawMessageProcessor({ db, scheduler });
  }

  get clockMs(): number {
    return this.clock.ms;
  }

  set clockMs(value: number) {
    this.clock.ms = value;
  }

  static async create(
    players: SimulatedPlayer[],
    options: { dryRun?: boolean } = {},
  ): Promise<Simulation> {
    const db = createInMemoryDatabase();
    const clock = { ms: START };
    const scheduler = new MessageScheduler(
      db,
      createNoopLogger(),
      () => clock.ms,
    );
    const registry = new PlayersRepository(db);
    const simulation = new Simulation(
      db,
      scheduler,
      clock,
      players.map((player) => registry.ensure(player)),
    );

    for (const player of players) {
      simulation.loginById.set(player.id, player.login);
      simulation.game.addPlayer(player.login, player.game);
    }

    await simulation.boot(options.dryRun ?? false);
    return simulation;
  }

  get now(): Date {
    return new Date(this.clockMs);
  }

  // A new bot process on the same database.
  async boot(dryRun = false): Promise<void> {
    this.service = new DispatcherService({
      channel: 'homkasfishingbot',
      db: this.db,
      defaultReplyTimeoutMs: 30_000,
      dryRun,
      logger: createNoopLogger(),
      now: (): Date => this.now,
      players: this.players,
      scheduler: this.scheduler,
    });
    await this.service.prepare();
  }

  // A message typed by hand on the player's own account.
  async say(login: string, text: string, atMs = this.clockMs): Promise<void> {
    await this.processRaw({
      author: login,
      text,
      at: new Date(atMs),
      recordedAt: this.now,
    });
    this.game.receive(login, text, atMs);
  }

  // The next message with this exact text is lost on its way to the game.
  dropNext(text: string): void {
    this.dropping.add(text);
  }

  async tick(): Promise<void> {
    for (const event of this.game.takeDue(this.clockMs)) {
      await this.processRaw({
        text: event.text,
        at: new Date(event.at),
        recordedAt: this.now,
      });
    }

    this.service.stepAll();

    for (const player of this.players) {
      const claimed = await this.scheduler.claimNext(player.id);

      if (claimed && this.dropping.delete(claimed.message)) {
        this.scheduler.markDeliveryUnknown(claimed, DROPPED_ERROR);
        this.dropped.push({
          at: this.clockMs,
          playerId: claimed.playerId ?? null,
          text: claimed.message,
        });
      } else if (claimed) {
        this.scheduler.markSent(claimed);
        this.sent.push({
          at: this.clockMs,
          playerId: claimed.playerId ?? null,
          text: claimed.message,
        });
        const login = claimed.playerId
          ? this.loginById.get(claimed.playerId)
          : null;

        if (login && !claimed.skipCommandSending) {
          this.game.receive(login, claimed.message, this.clockMs);
        }
      }

      this.clockMs += TICK_MS;
    }
  }

  async runFor(seconds: number): Promise<void> {
    for (let index = 0; index < seconds; index += 1) {
      await this.tick();
    }
  }

  async runUntil(done: () => boolean, maxSeconds = 600): Promise<void> {
    for (let index = 0; index < maxSeconds && !done(); index += 1) {
      await this.tick();
    }

    if (!done()) {
      throw new Error(`Condition not reached in ${maxSeconds}s`);
    }
  }

  texts(playerId?: string): string[] {
    return this.sent
      .filter((entry) => playerId === undefined || entry.playerId === playerId)
      .map((entry) => entry.text);
  }

  runs(playerId: string): Run[] {
    return this.dispatcher(playerId).runs.recent(playerId, 50);
  }

  activeRun(playerId: string, drillId: string): Run | undefined {
    return this.dispatcher(playerId)
      .runs.active(playerId)
      .find((run) => run.drillId === drillId);
  }

  startupState(playerId: string): StartupState {
    return this.dispatcher(playerId).lifecycle.startupState();
  }

  results(playerId: string): unknown[] {
    return this.db
      .select({ result: commandExecutions.result })
      .from(commandExecutions)
      .where(eq(commandExecutions.player_id, playerId))
      .all()
      .map((row) => (row.result ? JSON.parse(row.result) : null));
  }

  outboxStatuses(): string[] {
    return this.db
      .select({ status: outgoingCommands.status })
      .from(outgoingCommands)
      .all()
      .map((row) => row.status);
  }

  close(): void {
    closeInMemoryDatabase(this.db);
  }

  dispatcher(playerId: string): PlayerDispatcher {
    const dispatcher = this.service.dispatcherFor(playerId);

    if (!dispatcher) {
      throw new Error(`No dispatcher for ${playerId}`);
    }

    return dispatcher;
  }
}
