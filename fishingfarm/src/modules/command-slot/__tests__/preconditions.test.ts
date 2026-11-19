import { describe, expect, test } from 'bun:test';

import { BankCommands } from '../../../shared/protocol/commands/bank.js';
import type { Commands } from '../../../shared/protocol/commands/commands.js';
import { ExpeditionCommands } from '../../../shared/protocol/commands/expedition.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { at, world } from '../../drills/__tests__/world-fixture.js';
import { DrillKind } from '../../drills/drill.js';
import { CurrentLocation } from '../../world/world.types.js';
import { commandAllowed } from '../preconditions.js';

const SHORE_ONLY: Commands[] = [
  BankCommands.STATUS,
  BankCommands.DEPOSIT,
  BankCommands.WITHDRAW,
  FishingCommands.BOAT_UPGRADE,
  ExpeditionCommands.LAUNCH,
];
const ELSEWHERE = [
  CurrentLocation.Sea,
  CurrentLocation.Mine,
  CurrentLocation.Meadow,
];

const allowedAt = (command: Commands, location: CurrentLocation): boolean =>
  commandAllowed(
    DrillKind.Nonblocking,
    command,
    world({ location: at(location) }),
  );

describe('shore-only commands', () => {
  test.each(SHORE_ONLY)('%s goes out ashore only', (command) => {
    expect(allowedAt(command, CurrentLocation.Shore)).toBe(true);

    for (const location of ELSEWHERE) {
      expect(allowedAt(command, location)).toBe(false);
    }
  });

  test('wait while the place is unknown', () => {
    expect(
      commandAllowed(
        DrillKind.Nonblocking,
        BankCommands.STATUS,
        world({ location: null }),
      ),
    ).toBe(false);
  });

  test('the balance is asked anywhere', () => {
    expect(allowedAt(ProfileCommands.BALANCE, CurrentLocation.Sea)).toBe(true);
  });

  test.each([ExpeditionCommands.COLLECT, ExpeditionCommands.STATUS])(
    '%s goes out anywhere, trips included',
    (command) => {
      for (const location of [CurrentLocation.Shore, ...ELSEWHERE]) {
        expect(allowedAt(command, location)).toBe(true);
      }
    },
  );
});
