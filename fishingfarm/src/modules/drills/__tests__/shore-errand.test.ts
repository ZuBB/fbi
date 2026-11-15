import { describe, expect, test } from 'bun:test';

import { BankCommands } from '../../../shared/protocol/commands/bank.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import {
  CurrentLocation,
  Occupation,
  type Fact,
  type GuildRaid,
  type PlayerWorld,
  type SeaBoss,
} from '../../world/world.types.js';
import { command, StepKind, wait } from '../drill.js';
import { shoreErrand, type Urgency } from '../shore-errand.js';
import { at, commandOf, later, NOW, world } from './world-fixture.js';

const WORK = command(BankCommands.WITHDRAW, 'Withdraw');
const URGENT: Urgency = () => true;
const FULL_BOAT: Urgency = (seen) => seen.boat?.isFull ?? false;

const placed = (
  location: CurrentLocation,
  overrides: Partial<PlayerWorld> = {},
): PlayerWorld => world({ location: at(location), ...overrides });

const fact = <T>(value: T): Fact<T> => ({
  value,
  observedAt: NOW,
  messageId: 'fight',
});

const RAID: GuildRaid = {
  boss: '🗿 Морський Голем (тір 1)',
  hp: 15_000,
  startsAt: NOW,
  started: true,
  won: false,
  endedAt: null,
};

const BOSS: SeaBoss = {
  name: 'Гігантський Восьминіг',
  hp: 3_000,
  fleesAt: later(900),
  endedAt: null,
};

const shared = (
  overrides: Partial<PlayerWorld['shared']>,
): PlayerWorld['shared'] => ({ ...world().shared, ...overrides });

describe('shoreErrand', () => {
  test('passes a step that is not a command and claims nothing', () => {
    const waiting = wait('Deposit matures', later(60));

    expect(
      shoreErrand(placed(CurrentLocation.Shore), waiting, { now: NOW }),
    ).toEqual({ step: waiting, claims: false });
  });

  test('sends the command ashore and claims the player', () => {
    expect(
      shoreErrand(placed(CurrentLocation.Shore), WORK, { now: NOW }),
    ).toEqual({ step: WORK, claims: true });
  });

  test('waits for the shore at sea when the work can wait', () => {
    expect(
      shoreErrand(placed(CurrentLocation.Sea), WORK, { now: NOW }),
    ).toEqual({
      step: wait('Withdraw: waiting for the shore'),
      claims: false,
    });
  });

  test('brings the player back from the sea for urgent work', () => {
    const errand = shoreErrand(placed(CurrentLocation.Sea), WORK, {
      now: NOW,
      urgent: URGENT,
    });

    expect(commandOf(errand.step)).toBe(FishingCommands.RETURN);
    expect(errand.claims).toBe(true);
  });

  test('asks the urgency rule with the world and the time', () => {
    const full = placed(CurrentLocation.Sea, {
      boat: { load: 110, capacity: 110, isFull: true },
    });
    const options = { now: NOW, urgent: FULL_BOAT };

    expect(shoreErrand(full, WORK, options).claims).toBe(true);
    expect(shoreErrand(placed(CurrentLocation.Sea), WORK, options).claims).toBe(
      false,
    );
  });

  test.each([
    ['a guild raid', shared({ guildRaid: fact(RAID) })],
    ['a sea boss', shared({ seaBoss: fact(BOSS) })],
  ])('does not bring the player back during %s', (_name, fight) => {
    const errand = shoreErrand(
      placed(CurrentLocation.Sea, { shared: fight }),
      WORK,
      { now: NOW, urgent: URGENT },
    );

    expect(errand.step.kind).toBe(StepKind.Wait);
    expect(errand.claims).toBe(false);
  });

  test('brings the player back once the fight is over', () => {
    const over = shared({ guildRaid: fact({ ...RAID, endedAt: NOW }) });

    expect(
      shoreErrand(placed(CurrentLocation.Sea, { shared: over }), WORK, {
        now: NOW,
        urgent: URGENT,
      }).claims,
    ).toBe(true);
  });

  test.each([CurrentLocation.Mine, CurrentLocation.Meadow])(
    'never cuts a trip to the %s short, urgent or not',
    (location) => {
      const errand = shoreErrand(placed(location), WORK, {
        now: NOW,
        urgent: URGENT,
      });

      expect(errand.step.kind).toBe(StepKind.Wait);
      expect(errand.claims).toBe(false);
    },
  );

  test('waits while a trip is still under way', () => {
    const away = placed(CurrentLocation.Shore, {
      occupation: {
        kind: Occupation.Mining,
        endsAt: later(60),
        overdue: false,
      },
    });

    expect(shoreErrand(away, WORK, { now: NOW }).step.kind).toBe(StepKind.Wait);
  });

  test('waits while the place is unknown', () => {
    expect(
      shoreErrand(world({ location: null }), WORK, {
        now: NOW,
        urgent: URGENT,
      }),
    ).toEqual({
      step: wait('Withdraw: waiting for the shore'),
      claims: false,
    });
  });

  test('stops holding the player three minutes after the landing', () => {
    const ashore = placed(CurrentLocation.Shore);

    expect(shoreErrand(ashore, WORK, { now: later(179) })).toEqual({
      step: WORK,
      claims: true,
    });
    // The work still goes out; only the hold on the blocking drill ends.
    expect(shoreErrand(ashore, WORK, { now: later(180) })).toEqual({
      step: WORK,
      claims: false,
    });
  });
});
