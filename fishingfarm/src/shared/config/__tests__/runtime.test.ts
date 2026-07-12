import { describe, expect, test } from 'bun:test';

import {
  readFishingCommandRepeatIntervalMs,
  readApplySqliteMigrations,
  readSkipCommandSendingCommandIds,
} from '../runtime.js';
import { FishingCommands } from '../../protocol/commands/fishing.js';
import { OthersCommands } from '../../protocol/commands/others.js';
import { SocialCommands } from '../../protocol/commands/social.js';

describe('runtime fishing repeat interval config', () => {
  test('has no override by default', () => {
    expect(readFishingCommandRepeatIntervalMs({})).toBeUndefined();
  });

  test('reads an explicit millisecond override', () => {
    expect(
      readFishingCommandRepeatIntervalMs({ FISHING_COMMAND_REPEAT_INTERVAL_MS: '210000' }),
    ).toBe(210_000);
  });
});

describe('runtime command sending skip config', () => {
  test('defaults fishing and scout to skip command sending in development', () => {
    const ids = readSkipCommandSendingCommandIds({}, 'development');

    expect([...ids].toSorted()).toEqual([
      FishingCommands.FISHING,
      SocialCommands.SCOUT,
    ].toSorted());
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

    expect([...ids].toSorted()).toEqual([
      SocialCommands.SCOUT,
      OthersCommands.WEATHER,
    ].toSorted());
  });

  test('allows an explicit empty value to disable development defaults', () => {
    const ids = readSkipCommandSendingCommandIds(
      { SKIP_COMMAND_SENDING_COMMANDS: '' },
      'development',
    );

    expect([...ids]).toEqual([]);
  });
});

describe('runtime sqlite migration config', () => {
  test('does not apply sqlite migrations by default in development', () => {
    expect(readApplySqliteMigrations({}, 'development')).toBe(false);
  });

  test('applies sqlite migrations by default in production', () => {
    expect(readApplySqliteMigrations({}, 'production')).toBe(true);
  });

  test('allows enabling sqlite migrations explicitly in development', () => {
    expect(
      readApplySqliteMigrations({ SQLITE_APPLY_MIGRATIONS: 'true' }, 'development'),
    ).toBe(true);
  });

  test('allows disabling sqlite migrations explicitly in production', () => {
    expect(
      readApplySqliteMigrations({ SQLITE_APPLY_MIGRATIONS: 'false' }, 'production'),
    ).toBe(false);
  });
});
