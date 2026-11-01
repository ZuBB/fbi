import { describe, expect, test } from 'bun:test';

import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import {
  ResultReason,
  type CommandResult,
} from '../../command-slot/command-result.js';
import { FactName, type PlayerWorld } from '../../world/world.types.js';
import { StepKind } from '../drill.js';
import { fishSeedingDrill } from '../fish-seeding.drill.js';
import { ask, commandOf, NOW, ok, world } from './world-fixture.js';

const observed = (...facts: FactName[]): PlayerWorld =>
  world({ observedSince: (fact) => facts.includes(fact) });

describe('fish seeding drill', () => {
  test('does nothing for a seeded player', () => {
    expect(
      ask(fishSeedingDrill, { world: world({ fishCatchesSeeded: true }) }).kind,
    ).toBe(StepKind.Done);
  });

  test('reads the tier at once and waits for the player’s aquarium slot', () => {
    expect(
      commandOf(ask(fishSeedingDrill, { world: observed(), playerIndex: 2 })),
    ).toBe(ProfileCommands.ACHIEVEMENTS);

    const tierRead = observed(FactName.Achievements);

    expect(ask(fishSeedingDrill, { world: tierRead, playerIndex: 2 })).toEqual({
      kind: StepKind.Wait,
      reason: 'Wait for this player’s aquarium slot',
      until: new Date(NOW.getTime() + 10_000),
    });
    expect(
      commandOf(
        ask(fishSeedingDrill, {
          world: tierRead,
          playerIndex: 2,
          now: new Date(NOW.getTime() + 10_000),
        }),
      ),
    ).toBe(ProfileCommands.AQUARIUM);
  });

  test('asks for the tier, then the aquarium, then ends', () => {
    expect(commandOf(ask(fishSeedingDrill, { world: observed() }))).toBe(
      ProfileCommands.ACHIEVEMENTS,
    );
    expect(
      commandOf(
        ask(fishSeedingDrill, { world: observed(FactName.Achievements) }),
      ),
    ).toBe(ProfileCommands.AQUARIUM);
    expect(
      ask(fishSeedingDrill, {
        world: observed(FactName.Achievements, FactName.Aquarium),
      }).kind,
    ).toBe(StepKind.Done);
  });

  test('fails on a lost reply', () => {
    const timedOut: CommandResult = {
      ok: false,
      executionId: 'execution',
      command: ProfileCommands.AQUARIUM,
      request: { command: ProfileCommands.AQUARIUM },
      reason: ResultReason.Timeout,
      outcome: null,
    };

    expect(fishSeedingDrill.onResult?.({}, timedOut, world())).toEqual({
      failed: true,
      reason: `${ProfileCommands.AQUARIUM}: ${ResultReason.Timeout}`,
    });
    expect(
      fishSeedingDrill.onResult?.(
        {},
        ok(ProfileCommands.AQUARIUM, CommandOutcome.Answered),
        world(),
      ),
    ).toEqual({});
  });
});
