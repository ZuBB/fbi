import { expect, test } from 'bun:test';

import { commands } from '../commands.js';
import { SocialCommands } from '../social.js';

test('command aggregate includes relocation', () => {
  expect(commands[SocialCommands.RELOCATE]).toEqual({
    id: SocialCommands.RELOCATE,
    text: 'пересунутись',
    cooldownSeconds: 0,
  });
});
