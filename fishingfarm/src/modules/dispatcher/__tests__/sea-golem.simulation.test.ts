import { afterEach, describe, expect, test } from 'bun:test';

import { StartupState } from '../lifecycle.js';
import { RunStatus } from '../run.types.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

// The first registered player is the main one.
const MAIN = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const BOT = { id: '@thirdfile', login: 'thirdfile', twitchUserId: '1' };
const DRILL = 'sea-golem';
const RAID = /^(стоп|виплисти|рейд|!?атака|повернутись)$/u;

const startupCompleted = (simulation: Simulation, id: string): boolean =>
  simulation.startupState(id) === StartupState.Completed;

const raidTexts = (
  simulation: Simulation,
  id: string,
  since: number,
): string[] =>
  simulation.sent
    .slice(since)
    .filter((entry) => entry.playerId === id && RAID.test(entry.text))
    .map((entry) => entry.text);

const finished = (simulation: Simulation, id: string): boolean =>
  simulation
    .runs(id)
    .some((run) => run.drillId === DRILL && run.status === RunStatus.Completed);

describe('the sea golem raid in the simulated game', () => {
  let simulation: Simulation;

  afterEach(() => simulation.close());

  test('the main player summons, both fight to the win, and their drills resume', async () => {
    simulation = await Simulation.create([
      { ...MAIN, game: { location: GameLocation.Sea } },
      BOT,
    ]);
    simulation.service.control.start('fish', 'aggressive-fishing', MAIN.id);
    simulation.service.control.start('mine', 'guild-xp-mining', BOT.id);
    await simulation.runUntil(
      () => simulation.game.player(BOT.login).location === GameLocation.Mine,
      10 * 60,
    );
    const since = simulation.sent.length;

    simulation.service.control.start('raid-1', DRILL, MAIN.id);
    simulation.service.control.start('raid-2', DRILL, BOT.id);
    await simulation.runUntil(
      () => finished(simulation, MAIN.id) && finished(simulation, BOT.id),
      10 * 60,
    );

    const main = raidTexts(simulation, MAIN.id, since);
    const bot = raidTexts(simulation, BOT.id, since);

    // Switching stops fishing with 'повернутись' and mining with 'стоп'.
    expect(main.slice(0, 5)).toEqual([
      'повернутись',
      'виплисти',
      'рейд',
      'атака',
      '!атака',
    ]);
    expect(bot.slice(0, 4)).toEqual(['стоп', 'виплисти', 'атака', '!атака']);
    expect(bot).not.toContain('рейд');
    // 3000 HP at 300 a hit, shared by two players.
    expect([...main, ...bot].filter((text) => /атака/u.test(text)).length).toBe(
      10,
    );
    expect(main.at(-1)).toBe('повернутись');
    expect(bot.at(-1)).toBe('повернутись');
    expect(simulation.game.raid).toBeNull();
    expect(simulation.duplicates).toEqual([]);

    await simulation.runFor(30);
    expect(simulation.activeRun(MAIN.id, 'aggressive-fishing')?.status).toBe(
      RunStatus.Running,
    );
    expect(simulation.activeRun(BOT.id, 'guild-xp-mining')?.status).toBe(
      RunStatus.Running,
    );
  });

  test('a refused summons brings the main player back and resumes its drill', async () => {
    simulation = await Simulation.create([
      { ...MAIN, game: { location: GameLocation.Sea } },
    ]);
    simulation.game.raidMembers = 1;
    simulation.service.control.start('fish', 'aggressive-fishing', MAIN.id);
    await simulation.runUntil(() => startupCompleted(simulation, MAIN.id), 180);
    const since = simulation.sent.length;

    simulation.service.control.start('raid', DRILL, MAIN.id);
    await simulation.runUntil(() => finished(simulation, MAIN.id), 3 * 60);

    expect(raidTexts(simulation, MAIN.id, since)).toEqual([
      'повернутись',
      'виплисти',
      'рейд',
      'повернутись',
    ]);
    await simulation.runFor(10);
    expect(simulation.activeRun(MAIN.id, 'aggressive-fishing')?.status).toBe(
      RunStatus.Running,
    );
  });

  test('without a summons a player waits five minutes, then goes back', async () => {
    simulation = await Simulation.create([MAIN, BOT]);
    await simulation.runUntil(() => startupCompleted(simulation, BOT.id), 180);
    const since = simulation.sent.length;
    const startedAt = simulation.clockMs;

    simulation.service.control.start('raid', DRILL, BOT.id);
    await simulation.runUntil(() => finished(simulation, BOT.id), 7 * 60);

    expect(raidTexts(simulation, BOT.id, since)).toEqual([
      'виплисти',
      'повернутись',
    ]);
    expect(simulation.clockMs - startedAt).toBeGreaterThanOrEqual(5 * 60_000);
  });

  test('a drill stopped by hand before the raid stays stopped', async () => {
    simulation = await Simulation.create([MAIN]);
    simulation.game.raidMembers = 1;
    simulation.service.control.start('mine', 'guild-xp-mining', MAIN.id);
    await simulation.runUntil(() => startupCompleted(simulation, MAIN.id), 180);
    await simulation.runFor(10);
    simulation.service.control.stop('stop', 'guild-xp-mining', MAIN.id);
    await simulation.runFor(40);

    simulation.service.control.start('raid', DRILL, MAIN.id);
    await simulation.runUntil(() => finished(simulation, MAIN.id), 3 * 60);
    await simulation.runFor(10);

    expect(simulation.activeRun(MAIN.id, 'guild-xp-mining')).toBeUndefined();
  });
});
