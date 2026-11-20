import { afterEach, expect, test } from 'bun:test';

import { StartupState } from '../lifecycle.js';
import { RunStatus } from '../run.types.js';
import { GameLocation, type GamePlayer } from './support/fake-game.js';
import { Simulation, START } from './support/simulation.js';

const PLAYER = {
  id: '@linenmornings',
  login: 'linenmornings',
  twitchUserId: '1100000001',
};
const DRILL = 'expeditioning';
// What the drill sends, and what brings the player back for it.
const EXPEDITION_TEXTS = /^(?:!експедиція|продати|повернутись)/u;
const MINUTE_MS = 60_000;
const COUNT_TWO = { expedition: null, until: { kind: 'count', count: 2 } };

let simulation: Simulation;
// How many texts went out before the drill started; Initial sends its own.
let sentBefore = 0;

afterEach(() => simulation.close());

const expeditionTexts = (): string[] =>
  simulation
    .texts(PLAYER.id)
    .slice(sentBefore)
    .filter((text) => EXPEDITION_TEXTS.test(text));

const started = (): boolean =>
  simulation.startupState(PLAYER.id) === StartupState.Completed;

const create = async (game: Partial<GamePlayer>): Promise<GamePlayer> => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Shore, level: 10, ...game } },
  ]);
  await simulation.runUntil(started, 180);

  return simulation.game.player(PLAYER.login);
};

const start = (options: unknown = COUNT_TWO): void => {
  sentBefore = simulation.texts(PLAYER.id).length;
  expect(
    simulation.service.control.start('go', DRILL, PLAYER.id, options),
  ).toMatchObject({ ok: true });
};

const lastReason = (): string | undefined =>
  simulation.runs(PLAYER.id).find((run) => run.drillId === DRILL)?.lastStep
    ?.reason;

test('launches, waits, collects, and launches again after the cooldown', async () => {
  const player = await create({});

  start();
  await simulation.runFor(60);

  expect(expeditionTexts()).toEqual([
    '!експедиція статус',
    '!експедиція Джунглі',
  ]);
  expect(player.expedition?.title).toBe('Джунглі');

  simulation.clockMs = (player.expedition?.endsAt ?? 0) + 30_000;
  await simulation.runFor(60);

  expect(expeditionTexts().slice(2)).toEqual(['!експедиція забрати']);
  expect(player.goods.get('Кристал Джунглів')).toBe(1);
  expect(lastReason()).toStartWith('Cooldown, then Джунглі');

  // The cooldown runs 30 minutes from the harvest; the drill adds a minute.
  simulation.clockMs = player.expeditionReadyAt + 50_000;
  await simulation.runFor(5);

  expect(expeditionTexts()).toHaveLength(3);

  await simulation.runFor(30);

  expect(expeditionTexts().slice(3)).toEqual(['!експедиція Джунглі']);

  simulation.clockMs = (player.expedition?.endsAt ?? 0) + 30_000;
  await simulation.runFor(60);

  expect(expeditionTexts().slice(4)).toEqual(['!експедиція забрати']);
  expect(player.harvests).toBe(2);
  expect(
    simulation.runs(PLAYER.id).find((run) => run.drillId === DRILL),
  ).toMatchObject({
    status: RunStatus.Completed,
    memory: { launched: 2, collected: 2, voided: 0 },
  });
});

test('makes room before collecting, and never sells the finds', async () => {
  const player = await create({
    inventoryTotal: 40,
    expedition: { title: 'Джунглі', endsAt: START - MINUTE_MS },
    goods: new Map([
      ['Морква', 9],
      ['Морська сіль', 18],
      ['Кремінь', 8],
      ['Кристал Джунглів', 1],
    ]),
  });

  start();
  await simulation.runFor(60);

  // 36 of 40 used: 4 free, 6 short of the 10 kept.
  expect(expeditionTexts().slice(0, 3)).toEqual([
    '!експедиція статус',
    'продати кремінь 6',
    '!експедиція забрати',
  ]);
  expect(player.goods.get('Кремінь')).toBe(2);
  expect(player.goods.get('Кристал Джунглів')).toBe(2);
});

test('lets the loot wait when nothing may be sold', async () => {
  const player = await create({
    inventoryTotal: 30,
    expedition: { title: 'Джунглі', endsAt: START - MINUTE_MS },
  });

  start();
  await simulation.runFor(60);

  expect(expeditionTexts()).toEqual(['!експедиція статус']);
  expect(player.expedition).not.toBeNull();
  expect(lastReason()).toBe(
    'Inventory 27/30 and nothing to sell; Джунглі waits (0 of 2 collected)',
  );

  // Room made by hand shows on the next read, half an hour on.
  player.goods.set('Морська сіль', 0);
  simulation.clockMs += 31 * MINUTE_MS;
  await simulation.runFor(60);

  expect(expeditionTexts().slice(1, 2)).toEqual(['!експедиція забрати']);
});

test('collects at sea, and brings the player back only to launch', async () => {
  const player = await create({
    location: GameLocation.Sea,
    expedition: { title: 'Джунглі', endsAt: START - MINUTE_MS },
  });

  start();
  await simulation.runFor(60);

  expect(expeditionTexts()).toEqual([
    '!експедиція статус',
    '!експедиція забрати',
  ]);
  expect(player.location).toBe(GameLocation.Sea);

  simulation.clockMs = player.expeditionReadyAt + 50_000;
  await simulation.runFor(60);

  expect(expeditionTexts().slice(2)).toEqual([
    'повернутись',
    '!експедиція Джунглі',
  ]);
  expect(player.location).toBe(GameLocation.Shore);
  // The one out when the run started is collected, not counted.
  expect(simulation.activeRun(PLAYER.id, DRILL)?.memory).toMatchObject({
    launched: 1,
    collected: 0,
  });
});

test('fails below level 10, and is never started by itself', async () => {
  await create({ level: 9 });

  expect(simulation.activeRun(PLAYER.id, DRILL)).toBeUndefined();

  start();
  await simulation.runFor(30);

  expect(expeditionTexts()).toEqual([]);
  expect(
    simulation.runs(PLAYER.id).find((run) => run.drillId === DRILL),
  ).toMatchObject({
    status: RunStatus.Failed,
    reason: 'Expeditions open at level 10; the player is level 9',
  });
});
