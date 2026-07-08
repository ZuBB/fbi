import { describe, expect, test } from 'bun:test';

import { readSkipCommandSendingCommandIds } from './runtime.js';
import { FishingCommands } from '../protocol/commands/fishing.js';
import { OthersCommands } from '../protocol/commands/others.js';
import { SocialCommands } from '../protocol/commands/social.js';

describe('runtime command sending skip config', () => {
  test('defaults fishing and scout to skip command sending in development', () => {
    const ids = readSkipCommandSendingCommandIds({}, 'development');

    expect([...ids].sort()).toEqual([
      FishingCommands.FISHING,
      SocialCommands.SCOUT,
    ].sort());
  });

  test('defaults to no skipped command sending in production', () => {
    const ids = readSkipCommandSendingCommandIds({}, 'production');

    expect([...ids]).toEqual([]);
  });

  test('uses explicit comma-separated skip command sending ids', () => {
    const ids = readSkipCommandSendingCommandIds(
      { SKIP_COMMAND_SENDING_COMMANDS: 'weather, scout,  ' },
      'production',
    );

    expect([...ids].sort()).toEqual([
      SocialCommands.SCOUT,
      OthersCommands.WEATHER,
    ].sort());
  });

  test('allows an explicit empty value to disable development defaults', () => {
    const ids = readSkipCommandSendingCommandIds(
      { SKIP_COMMAND_SENDING_COMMANDS: '' },
      'development',
    );

    expect([...ids]).toEqual([]);
  });
});
