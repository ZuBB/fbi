import { expect, test } from 'bun:test';

import { commands } from '../commands.js';
import { FILLER_COMMANDS, selectFillerCommand } from '../filler.js';
import { SocialCommands } from '../social.js';

test('command aggregate includes relocation', () => {
  expect(commands[SocialCommands.RELOCATE]).toEqual({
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
