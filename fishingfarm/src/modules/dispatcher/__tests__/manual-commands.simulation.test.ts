import { afterEach, expect, test } from 'bun:test';

import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import type { Commands } from '../../../shared/protocol/commands/commands.js';
import { DailiesCommands } from '../../../shared/protocol/commands/dailies.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { StartupState } from '../lifecycle.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

const PLAYER = {
  id: '@thirdfile',
  login: 'thirdfile',
  twitchUserId: '1591157117',
};
const UPGRADE = 'човен покращити';
const CANCEL_QUEST = 'дейлі відмінити';
const QUEST = 'Спіймай 5 Бичків';
const NEXT = 'сп';
// Each account's messages go out at least two seconds apart.
const SEND_SPACING_MS = 2_000;

let simulation: Simulation;

afterEach(() => simulation.close());

const sentAt = (text: string): number => {
  const entry = simulation.sent.find(
    (sent) => sent.playerId === PLAYER.id && sent.text === text,
  );

  if (!entry) {
    throw new Error(`${text} was never sent`);
  }

  return entry.at;
};

const resultOf = (command: Commands): unknown =>
  simulation
    .results(PLAYER.id)
    .find(
      (result) => (result as { command?: string } | null)?.command === command,
    );

// Startup is done and the background drills have had their first say.
const settle = async (): Promise<void> => {
  await simulation.runUntil(
    () => simulation.startupState(PLAYER.id) === StartupState.Completed,
    180,
  );
  await simulation.runFor(120);
};

// The command's reply frees the slot, so the next command does not wait out
// the 30-second reply timeout.
const typeThenNext = async (text: string): Promise<void> => {
  simulation.service.control.manualCommand(text, PLAYER.id);
  simulation.service.control.manualCommand(NEXT, PLAYER.id);
  await simulation.runUntil(() => simulation.texts(PLAYER.id).includes(NEXT));

  expect(sentAt(NEXT) - sentAt(text)).toBeLessThanOrEqual(
    SEND_SPACING_MS + 1_000,
  );
};

const typeUpgradeThenNext = (): Promise<void> => typeThenNext(UPGRADE);

test('frees the slot as soon as the boat is upgraded', async () => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Shore, boatLevel: 1 } },
  ]);
  await settle();

  await typeUpgradeThenNext();

  expect(simulation.game.player(PLAYER.login).boatLevel).toBe(2);
  expect(resultOf(FishingCommands.BOAT_UPGRADE)).toMatchObject({
    ok: true,
    outcome: CommandOutcome.Upgraded,
  });
});

test('frees the slot when the game refuses an upgrade at sea', async () => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Sea, boatLevel: 1 } },
  ]);
  await settle();

  await typeUpgradeThenNext();

  expect(resultOf(FishingCommands.BOAT_UPGRADE)).toMatchObject({
    ok: false,
    outcome: CommandOutcome.NotAtShore,
  });
});

test('frees the slot when the boat is already at its top level', async () => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Shore } },
  ]);
  await settle();

  await typeUpgradeThenNext();

  expect(resultOf(FishingCommands.BOAT_UPGRADE)).toMatchObject({
    ok: false,
    outcome: CommandOutcome.MaxLevel,
  });
});

test('still asks for the boat details with човен alone', async () => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Shore } },
  ]);
  await settle();

  simulation.service.control.manualCommand('човен', PLAYER.id);
  await simulation.runFor(5);

  expect(resultOf(FishingCommands.BOAT_DETAILS)).toMatchObject({
    ok: true,
    outcome: CommandOutcome.Answered,
  });
  expect(resultOf(FishingCommands.BOAT_UPGRADE)).toBeUndefined();
});

test('frees the slot as soon as the daily quest is cancelled', async () => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Shore } },
  ]);
  await settle();
  simulation.game.player(PLAYER.login).quest = QUEST;

  await typeThenNext(CANCEL_QUEST);

  expect(simulation.game.player(PLAYER.login).quest).toBeNull();
  expect(resultOf(DailiesCommands.QUEST_CANCEL)).toMatchObject({
    ok: true,
    outcome: CommandOutcome.Cancelled,
  });
});

test('frees the slot when there is no daily quest to cancel', async () => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Shore } },
  ]);
  await settle();
  simulation.game.player(PLAYER.login).quest = null;

  await typeThenNext(CANCEL_QUEST);

  expect(resultOf(DailiesCommands.QUEST_CANCEL)).toMatchObject({
    ok: false,
    outcome: CommandOutcome.NoActiveQuest,
  });
});
