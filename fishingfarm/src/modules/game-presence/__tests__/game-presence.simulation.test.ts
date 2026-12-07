import { afterEach, describe, expect, test } from 'bun:test';

import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { GameLocation } from '../../dispatcher/__tests__/support/fake-game.js';
import { Simulation } from '../../dispatcher/__tests__/support/simulation.js';
import { StartupState } from '../../dispatcher/lifecycle.js';
import { GAME_OFFLINE_PAUSE } from '../../scheduler/mute-pauses.js';
import {
  createGamePresenceService,
  type GamePresenceService,
} from '../game-presence-service.js';
import { StreamStatus } from '../game-silence.decision.js';

const LOGINS = ['gazdazubb', 'thirdfile', 'plainvale', 'dusk_rue', 'linen'];
const PLAYERS = LOGINS.map((login, index) => ({
  id: `@${login}`,
  login,
  twitchUserId: String(index + 1),
  game: { location: GameLocation.Shore },
}));
const PROBE = '!погода';

const gameMessage = (at: Date): MessageEventEnvelope =>
  ({
    occuredAt: at.toISOString(),
    transformedEvent: { author: 'HomkasFishingBot' },
  }) as MessageEventEnvelope;

describe('a game that stops answering', () => {
  let simulation: Simulation;
  let presence: GamePresenceService;
  let stream: StreamStatus;

  afterEach(() => simulation.close());

  const boot = async (players = PLAYERS): Promise<void> => {
    stream = StreamStatus.Unknown;
    simulation = await Simulation.create(players);
    for (const player of players) {
      simulation.game.player(player.login).silent = true;
    }
    presence = createGamePresenceService({
      channel: 'homkasfishingbot',
      db: simulation.db,
      dryRun: false,
      logger: createNoopLogger(),
      now: (): Date => simulation.now,
      onRecovered: (): void => simulation.service.recoverStartups(),
      playerIds: players.map((player) => player.id),
      readStreamStatus: async (): Promise<StreamStatus> => stream,
      scheduler: simulation.scheduler,
    });
  };

  const run = async (seconds: number): Promise<void> => {
    const until = simulation.clockMs + seconds * 1_000;

    while (simulation.clockMs < until) {
      await simulation.tick();
      await presence.tick();
    }
  };

  const paused = (): boolean =>
    simulation.scheduler
      .getPauseState()
      .some((pause) => pause.reason === GAME_OFFLINE_PAUSE);

  const allStarted = (): boolean =>
    PLAYERS.every(
      (player) => simulation.startupState(player.id) === StartupState.Completed,
    );

  test('pauses everyone, sends only probes, and recovers startup', async () => {
    await boot();
    await run(100);
    expect(paused()).toBe(false);

    await run(100);
    expect(paused()).toBe(true);

    const sentAtPause = simulation.sent.length;
    await run(15 * 60);

    const during = simulation.texts().slice(sentAtPause);
    expect(during.length).toBeGreaterThanOrEqual(2);
    expect(during.length).toBeLessThanOrEqual(3);
    expect(new Set(during)).toEqual(new Set([PROBE]));

    for (const player of PLAYERS) {
      simulation.game.player(player.login).silent = false;
    }
    presence.observe(gameMessage(simulation.now));
    expect(paused()).toBe(false);

    await run(5 * 60);
    expect(allStarted()).toBe(true);
  });

  test('ignores a backlog message from before the pause', async () => {
    await boot();
    const beforePause = simulation.now;
    await run(200);

    presence.observe(gameMessage(beforePause));

    expect(paused()).toBe(true);
  });

  test('pauses sooner when the stream is off', async () => {
    await boot();
    stream = StreamStatus.Offline;
    await run(130);

    expect(paused()).toBe(true);
  });

  test('stays quiet while the game answers', async () => {
    await boot();
    for (const player of PLAYERS) {
      simulation.game.player(player.login).silent = false;
    }
    stream = StreamStatus.Offline;

    for (let index = 0; index < 20; index += 1) {
      await run(30);
      presence.observe(gameMessage(simulation.now));
    }

    expect(paused()).toBe(false);
  });
});
