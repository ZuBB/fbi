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
import {
  MessageScheduler,
  type ClaimedSchedulerMessage,
} from '../../../scheduler/index.js';
import { DispatcherService } from '../../dispatcher-service.js';
import type { StartupState } from '../../lifecycle.js';
import type { PlayerDispatcher } from '../../player-dispatcher.js';
import type { Run } from '../../run.types.js';
import { FakeGame, type GamePlayer } from './fake-game.js';

export const START = Date.parse('2026-10-19T10:00:07.000Z');
const TICK_MS = 1_000;
const DROPPED_ERROR = 'Twitch never confirmed the message';
const DUPLICATE_ERROR = 'Message dropped: msg_duplicate';
// Twitch refuses a message identical to the account's previous one this soon.
const TWITCH_DUPLICATE_WINDOW_MS = 30_000;

export type SimulatedPlayer = PlayerRegistration & {
  id: string;
  game?: Partial<GamePlayer>;
};

type Sent = { at: number; playerId: string | null; text: string };
type Accepted = { at: number; text: string };

// Drives the real processor, outbox, slot, and dispatcher against a fake game
// on a fake clock: game replies, then one dispatcher step, then one send.
export class Simulation {
  readonly game = new FakeGame();
  readonly sent: Sent[] = [];
  // Messages Twitch swallowed: claimed, never confirmed, never delivered.
  readonly dropped: Sent[] = [];
  // Resends Twitch refused because the earlier copy had already landed.
  readonly duplicates: Sent[] = [];
  private readonly dropping = new Map<string, number>();
  private readonly losingAck = new Set<string>();
  // The last message each account got into the chat.
  private readonly accepted = new Map<string, Accepted>();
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

  // The next sends with this exact text are lost on their way to the game.
  dropNext(text: string, times = 1): void {
    this.dropping.set(text, (this.dropping.get(text) ?? 0) + times);
  }

  // The next send with this text reaches the game, but Twitch's confirmation
  // never comes back.
  loseAckNext(text: string): void {
    this.losingAck.add(text);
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

      if (claimed) {
        this.send(player.id, claimed);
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

  private send(playerId: string, claimed: ClaimedSchedulerMessage): void {
    const entry = {
      at: this.clockMs,
      playerId: claimed.playerId ?? null,
      text: claimed.message,
    };
    const drops = this.dropping.get(claimed.message) ?? 0;
    const previous = this.accepted.get(playerId);

    if (drops > 0) {
      this.dropping.set(claimed.message, drops - 1);
      this.scheduler.markUnconfirmed(claimed, DROPPED_ERROR);
      this.dropped.push(entry);
      return;
    }

    if (
      previous?.text === claimed.message &&
      this.clockMs - previous.at < TWITCH_DUPLICATE_WINDOW_MS
    ) {
      this.scheduler.markFailed(claimed, DUPLICATE_ERROR, true);
      this.duplicates.push(entry);
      return;
    }

    if (this.losingAck.delete(claimed.message)) {
      this.scheduler.markUnconfirmed(claimed, DROPPED_ERROR);
    } else {
      this.scheduler.markSent(claimed);
    }

    this.sent.push(entry);
    this.accepted.set(playerId, { at: this.clockMs, text: claimed.message });
    const login = claimed.playerId
      ? this.loginById.get(claimed.playerId)
      : null;

    if (login && !claimed.skipCommandSending) {
      this.game.receive(login, claimed.message, this.clockMs);
    }
  }

  dispatcher(playerId: string): PlayerDispatcher {
    const dispatcher = this.service.dispatcherFor(playerId);

    if (!dispatcher) {
      throw new Error(`No dispatcher for ${playerId}`);
    }

    return dispatcher;
  }
}
