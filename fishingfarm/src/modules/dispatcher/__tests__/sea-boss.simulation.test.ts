import { afterEach, describe, expect, test } from 'bun:test';

import { asc, eq } from 'drizzle-orm';

import { commandExecutions } from '../../../infra/db/schema.js';
import { FILLER_COMMANDS } from '../../../shared/protocol/commands/filler.js';
import { SocialCommands } from '../../../shared/protocol/commands/social.js';
import { StartupState } from '../lifecycle.js';
import { RunStatus } from '../run.types.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const BOSS = /^(стоп|виплисти|!?атака|повернутись)$/u;
const ROUTINE = /^(р|копати|збирати|продати .+)$/u;
const FILLERS = new Set<string>(FILLER_COMMANDS);

const startupCompleted = (simulation: Simulation): boolean =>
  simulation.startupState(PLAYER.id) === StartupState.Completed;

const sentSince = (simulation: Simulation, since: number): string[] =>
  simulation.sent.slice(since).map((entry) => entry.text);

// The boss texts in order, and whether a routine command slipped in before
// the player was brought back.
const fight = (
  simulation: Simulation,
  since: number,
): { boss: string[]; routineDuringFight: string[] } => {
  const texts = sentSince(simulation, since);
  const end = texts.indexOf('повернутись');
  const during = end === -1 ? texts : texts.slice(0, end);

  return {
    boss: texts.filter((text) => BOSS.test(text)),
    routineDuringFight: during.filter((text) => ROUTINE.test(text)),
  };
};

// The drill behind each attack, in the order they were issued.
const attackers = (simulation: Simulation): (string | undefined)[] => {
  const runs = simulation.runs(PLAYER.id);

  return simulation.db
    .select({ runId: commandExecutions.run_id })
    .from(commandExecutions)
    .where(eq(commandExecutions.command_id, SocialCommands.ATTACK))
    .orderBy(asc(commandExecutions.created_at))
    .all()
    .map(({ runId }) => runs.find((run) => run.id === runId)?.drillId);
};

const returnedAfter = (simulation: Simulation, since: number): boolean =>
  sentSince(simulation, since).includes('повернутись') &&
  simulation.game.player(PLAYER.login).location === GameLocation.Shore;

describe('the sea boss in the simulated game', () => {
  let simulation: Simulation;

  afterEach(() => simulation.close());

  test('pulls a miner out, fights to the kill, brings them back, and mining carries on', async () => {
    simulation = await Simulation.create([PLAYER]);
    simulation.service.control.start('mine', 'guild-xp-mining', PLAYER.id);
    await simulation.runUntil(
      () => simulation.game.player(PLAYER.login).location === GameLocation.Mine,
      10 * 60,
    );
    const since = simulation.sent.length;

    simulation.game.spawnBoss(simulation.clockMs);
    await simulation.runUntil(() => returnedAfter(simulation, since), 10 * 60);

    expect(simulation.game.boss).toBeNull();
    expect(fight(simulation, since)).toEqual({
      boss: [
        'стоп',
        'виплисти',
        // 3000 HP at 300 a hit; the texts alternate, so no filler is needed.
        'атака',
        '!атака',
        'атака',
        '!атака',
        'атака',
        '!атака',
        'атака',
        '!атака',
        'атака',
        '!атака',
        'повернутись',
      ],
      routineDuringFight: [],
    });
    expect(sentSince(simulation, since).filter((t) => FILLERS.has(t))).toEqual(
      [],
    );
    expect(simulation.duplicates).toEqual([]);

    await simulation.runUntil(
      () => simulation.game.player(PLAYER.login).location === GameLocation.Mine,
      15 * 60,
    );
    expect(simulation.activeRun(PLAYER.id, 'guild-xp-mining')?.status).toBe(
      RunStatus.Running,
    );
  });

  test('holds aggressive fishing during the fight and lets it sail again after', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Sea } },
    ]);
    simulation.service.control.start('fish', 'aggressive-fishing', PLAYER.id);
    await simulation.runUntil(
      () => startupCompleted(simulation) && simulation.texts().includes('р'),
      10 * 60,
    );
    const since = simulation.sent.length;

    simulation.game.spawnBoss(simulation.clockMs);
    await simulation.runUntil(() => returnedAfter(simulation, since), 10 * 60);

    expect(fight(simulation, since).routineDuringFight).toEqual([]);

    const back = simulation.sent.length;

    await simulation.runUntil(
      () => sentSince(simulation, back).includes('р'),
      10 * 60,
    );
    expect(sentSince(simulation, back).filter((t) => BOSS.test(t))).toEqual([
      'виплисти',
    ]);
  });

  test('brings the player back when someone else beats the boss', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Sea } },
    ]);
    await simulation.runUntil(() => startupCompleted(simulation), 3 * 60);
    await simulation.runFor(30);
    const since = simulation.sent.length;

    simulation.game.spawnBoss(simulation.clockMs);
    await simulation.runUntil(
      () => sentSince(simulation, since).includes('!атака'),
      2 * 60,
    );
    simulation.game.defeatBoss(simulation.clockMs, '@neohomka: 2400шк');
    await simulation.runUntil(() => returnedAfter(simulation, since), 2 * 60);

    expect(fight(simulation, since).boss.at(-1)).toBe('повернутись');
  });

  test('a player whose sea-boss drill is stopped stays out of fights', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Sea } },
    ]);
    simulation.service.control.start('fish', 'aggressive-fishing', PLAYER.id);
    await simulation.runUntil(() => startupCompleted(simulation), 3 * 60);
    await simulation.runFor(5);
    simulation.service.control.stop('out', 'sea-boss', PLAYER.id);
    const since = simulation.sent.length;

    simulation.game.spawnBoss(simulation.clockMs);
    await simulation.runFor(6 * 60);

    const texts = sentSince(simulation, since);

    expect(texts.filter((text) => /атака/u.test(text))).toEqual([]);
    expect(texts).toContain('р');
  });

  test('a guild raid outranks the sea boss, which is fought once the raid is won', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Sea } },
    ]);
    simulation.service.control.start('fish', 'aggressive-fishing', PLAYER.id);
    await simulation.runUntil(() => startupCompleted(simulation), 3 * 60);
    const since = simulation.sent.length;

    simulation.service.control.start('raid', 'sea-golem', PLAYER.id);
    await simulation.runUntil(
      () => sentSince(simulation, since).includes('!атака'),
      5 * 60,
    );
    simulation.game.spawnBoss(simulation.clockMs);
    await simulation.runUntil(
      () =>
        simulation
          .runs(PLAYER.id)
          .some(
            (run) =>
              run.drillId === 'sea-golem' && run.status === RunStatus.Completed,
          ),
      12 * 60,
    );

    const texts = sentSince(simulation, since).filter((text) =>
      /^(стоп|виплисти|рейд|!?атака|повернутись)$/u.test(text),
    );
    const back = texts.indexOf('повернутись', 1);

    // The switch stops fishing, the raid takes ten hits, then the sea boss
    // ten more; the only way back is after the boss is beaten.
    expect(texts.slice(0, 3)).toEqual(['повернутись', 'виплисти', 'рейд']);
    expect(
      texts.slice(3, back).filter((text) => /атака/u.test(text)),
    ).toHaveLength(20);
    expect(texts.slice(3, back).every((text) => /атака/u.test(text))).toBe(
      true,
    );
    expect(attackers(simulation)).toEqual([
      ...Array<string>(10).fill('sea-golem'),
      ...Array<string>(10).fill('sea-boss'),
    ]);
    expect(simulation.game.raid).toBeNull();
    expect(simulation.game.boss).toBeNull();

    await simulation.runUntil(
      () => simulation.activeRun(PLAYER.id, 'aggressive-fishing') !== undefined,
      60,
    );
  });

  test('startup waits for the boss to go before undoing its probe', async () => {
    simulation = await Simulation.create([PLAYER]);
    simulation.game.spawnBoss(simulation.clockMs);
    await simulation.runFor(60);

    // The probe sailed out; the game would refuse the way back.
    expect(simulation.game.player(PLAYER.login).location).toBe(
      GameLocation.Sea,
    );
    expect(simulation.texts()).not.toContain('повернутись');
    expect(startupCompleted(simulation)).toBe(false);

    simulation.game.defeatBoss(simulation.clockMs, '@neohomka: 3000шк');
    await simulation.runUntil(() => startupCompleted(simulation), 3 * 60);

    expect(simulation.texts()).toContain('повернутись');
  });
});
