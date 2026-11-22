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
// What the drill sends besides `інв` and `профіль`.
const EXPEDITION_TEXTS = /^(?:!експедиція|продати|рівень)/u;
const MINUTE_MS = 60_000;
const BACK = { title: 'Джунглі', endsAt: START - MINUTE_MS };

let simulation: Simulation;

afterEach(() => simulation.close());

const expeditionTexts = (): string[] =>
  simulation.texts(PLAYER.id).filter((text) => EXPEDITION_TEXTS.test(text));

const started = (): boolean =>
  simulation.startupState(PLAYER.id) === StartupState.Completed;

const create = async (game: Partial<GamePlayer>): Promise<GamePlayer> => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Shore, level: 10, ...game } },
  ]);
  await simulation.runUntil(started, 180);

  return simulation.game.player(PLAYER.login);
};

const lastReason = (): string | undefined =>
  simulation.activeRun(PLAYER.id, DRILL)?.lastStep?.reason;

test('asks what level 11 needs, gathers it, buys the level, and goes on', async () => {
  const player = await create({
    xp: 60_000,
    goods: new Map([['Кристал Джунглів', 1]]),
    expeditionLoot: [['Кристал Джунглів', 2]],
  });

  await simulation.runFor(60);

  // Started by itself once Initial was done.
  expect(simulation.activeRun(PLAYER.id, DRILL)?.status).toBe(
    RunStatus.Running,
  );
  expect(expeditionTexts()).toEqual([
    '!експедиція статус',
    'рівень',
    '!експедиція Джунглі',
  ]);

  simulation.clockMs = (player.expedition?.endsAt ?? 0) + 30_000;
  await simulation.runFor(90);

  // The harvest makes 3 crystals: `рівень` buys level 11, and the next
  // `рівень` tells what level 12 needs.
  expect(expeditionTexts().slice(3)).toEqual([
    '!експедиція забрати',
    'рівень',
    'рівень',
  ]);
  expect(player.level).toBe(11);
  expect(player.goods.get('Кристал Джунглів')).toBe(0);
  expect(simulation.duplicates).toEqual([]);
  expect(lastReason()).toBe(
    'Cooldown, then Печери; level 12: 💠Печерний діамант 0/2, 🪨Сталактит 0/5',
  );

  simulation.clockMs = player.expeditionReadyAt + 2 * MINUTE_MS;
  await simulation.runFor(30);

  expect(expeditionTexts().slice(6)).toEqual(['!експедиція Печери']);
});

test('waits for the XP with the goods in, and asks again an hour on', async () => {
  const player = await create({
    xp: 50_209,
    goods: new Map([['Кристал Джунглів', 3]]),
  });

  await simulation.runFor(60);

  expect(expeditionTexts()).toEqual(['!експедиція статус', 'рівень']);
  expect(lastReason()).toBe(
    'Level 11 waits for XP: 50209/58000; level 11: 💎Кристал Джунглів 3/3',
  );

  player.xp = 58_500;
  simulation.clockMs += 61 * MINUTE_MS;
  await simulation.runFor(60);

  expect(expeditionTexts().slice(2, 4)).toEqual(['рівень', 'рівень']);
  expect(player.level).toBe(11);
});

test('makes room before collecting, and never sells the finds', async () => {
  const player = await create({
    inventoryTotal: 40,
    expedition: BACK,
    goods: new Map([
      ['Морква', 9],
      ['Морська сіль', 18],
      ['Кремінь', 8],
      ['Кристал Джунглів', 1],
    ]),
  });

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
  const player = await create({ inventoryTotal: 30, expedition: BACK });

  await simulation.runFor(60);

  expect(expeditionTexts()).toEqual(['!експедиція статус']);
  expect(player.expedition).not.toBeNull();
  expect(lastReason()).toBe(
    'Inventory 27/30 and nothing to sell; Джунглі waits',
  );

  // Room made by hand shows on the next read, half an hour on.
  player.goods.set('Морська сіль', 0);
  simulation.clockMs += 31 * MINUTE_MS;
  await simulation.runFor(60);

  expect(expeditionTexts().slice(1, 2)).toEqual(['!експедиція забрати']);
});

test('collects at sea, and comes back ashore to launch', async () => {
  const player = await create({
    location: GameLocation.Sea,
    expedition: BACK,
  });

  await simulation.runFor(60);

  // `рівень` is answered at sea too, and the cooldown keeps the player out.
  expect(expeditionTexts()).toEqual([
    '!експедиція статус',
    '!експедиція забрати',
    'рівень',
  ]);
  expect(player.location).toBe(GameLocation.Sea);
  expect(lastReason()).toStartWith('Cooldown, then Джунглі');

  simulation.clockMs = player.expeditionReadyAt + 50_000;
  const before = simulation.texts(PLAYER.id).length;
  await simulation.runFor(60);

  const sent = simulation.texts(PLAYER.id).slice(before);
  const landing = sent.indexOf('повернутись');

  // Brought back for it, the launch goes out first ashore.
  expect(landing).toBeGreaterThanOrEqual(0);
  expect(sent[landing + 1]).toBe('!експедиція Джунглі');
  expect(player.expedition?.title).toBe('Джунглі');
});

test('rests below level 10, and starts at the level-up', async () => {
  const player = await create({ level: 9 });

  await simulation.runFor(30);

  expect(expeditionTexts()).toEqual([]);
  expect(lastReason()).toBe(
    'Expeditions open at level 10; the player is level 9',
  );

  player.level = 10;
  simulation.game.broadcast(
    '⬆️ @linenmornings досяг рівня 10 — Бог рибалки! 🎉',
    simulation.clockMs,
  );
  await simulation.runFor(60);

  expect(expeditionTexts()).toEqual([
    '!експедиція статус',
    'рівень',
    '!експедиція Джунглі',
  ]);
});
