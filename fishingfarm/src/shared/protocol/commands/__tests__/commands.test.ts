import { expect, test } from 'bun:test';

import { BotsMessageType } from '../../bots-message-type.js';
import { CommandOutcome } from '../command-outcome.js';
import { commands } from '../commands.js';
import { FILLER_COMMANDS, selectFillerCommand } from '../filler.js';
import { FishingCommands } from '../fishing.js';
import { ResourcesCommands } from '../resources.js';
import { SocialCommands } from '../social.js';

test('command aggregate includes relocation', () => {
  expect(commands[SocialCommands.RELOCATE]).toMatchObject({
    id: SocialCommands.RELOCATE,
    text: 'пересунутись',
    cooldownSeconds: 0,
  });
});

test('selects every filler candidate without exceeding the array bounds', () => {
  expect(selectFillerCommand(() => 0)).toBe(FILLER_COMMANDS[0]);
  expect(selectFillerCommand(() => 0.999_999)).toBe(
    FILLER_COMMANDS[FILLER_COMMANDS.length - 1],
  );
});

test('sail treats every startup-probe location as a successful outcome', () => {
  const replies = commands[FishingCommands.SAIL].replies!;

  expect(replies[BotsMessageType.BOAT_LEFT_MARINA]).toEqual({
    outcome: CommandOutcome.Departed,
    ok: true,
  });
  expect(replies[BotsMessageType.STILL_BUSY_WITH_MINING]?.ok).toBe(true);
  expect(replies[BotsMessageType.STILL_BUSY_WITH_GATHERING]?.ok).toBe(true);
  expect(replies[BotsMessageType.ALREADY_ON_WATER]?.ok).toBe(true);
});

test('only movement and activity commands occupy the avatar', () => {
  const bodyCommands = Object.values(commands)
    .filter((command) => command.body)
    .map((command) => command.id)
    .toSorted();

  expect(bodyCommands).toEqual(
    [
      ResourcesCommands.Dig,
      FishingCommands.FISHING,
      ResourcesCommands.Gather,
      ResourcesCommands.Stop,
      FishingCommands.RETURN,
      FishingCommands.SAIL,
    ].toSorted(),
  );
});
