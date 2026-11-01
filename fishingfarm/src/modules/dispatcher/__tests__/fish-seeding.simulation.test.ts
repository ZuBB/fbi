import { afterEach, expect, test } from 'bun:test';

import { FishCatchesRepository } from '../../../infra/db/index.js';
import { AQUARIUM_KINDS } from '../../processor/testing/fish-chat-lines.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation, START } from './support/simulation.js';

const FIRST = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const SECOND = {
  id: '@teammate_one',
  login: 'teammate_one',
  twitchUserId: '9000000001',
};
const SEEDING_TEXTS = new Set(['досягнення', 'акваріум']);

let simulation: Simulation;

afterEach(() => simulation.close());

const sentAt = (playerId: string, text: string): number[] =>
  simulation.sent
    .filter((entry) => entry.playerId === playerId && entry.text === text)
    .map((entry) => entry.at);

// Slots count from the run start, so the first player's startup eats into
// the gap; the replies still never overlap.
test('seeds each player once, the second at least its slot after the start', async () => {
  simulation = await Simulation.create([
    { ...FIRST, game: { location: GameLocation.Shore } },
    { ...SECOND, game: { location: GameLocation.Shore } },
  ]);
  const fishCatches = new FishCatchesRepository(simulation.db);
  simulation.service.control.start('f-1', 'fish-seeding', FIRST.id);
  simulation.service.control.start('f-2', 'fish-seeding', SECOND.id);

  await simulation.runUntil(
    () => fishCatches.isSeeded(FIRST.id) && fishCatches.isSeeded(SECOND.id),
    300,
  );

  const [firstAquarium] = sentAt(FIRST.id, 'акваріум');
  const [secondAquarium] = sentAt(SECOND.id, 'акваріум');

  expect(firstAquarium).toBeLessThan(secondAquarium ?? 0);
  expect(secondAquarium).toBeGreaterThanOrEqual(START + 5_000);

  for (const playerId of [FIRST.id, SECOND.id]) {
    const rows = fishCatches.list(playerId);

    expect(rows).toHaveLength(AQUARIUM_KINDS);
    expect(rows.reduce((sum, row) => sum + row.count, 0)).toBe(15_000);
  }

  simulation.service.control.start('f-3', 'fish-seeding', FIRST.id);
  await simulation.runFor(120);

  expect(
    simulation.texts(FIRST.id).filter((text) => SEEDING_TEXTS.has(text)),
  ).toEqual(['досягнення', 'акваріум']);
});
