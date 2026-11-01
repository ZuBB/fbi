import { describe, expect, test } from 'bun:test';

import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import { SocialCommands } from '../../../shared/protocol/commands/social.js';
import {
  ResultReason,
  type CommandResult,
} from '../../command-slot/command-result.js';
import {
  CurrentLocation,
  type Fact,
  type GuildRaid,
  type PlayerWorld,
} from '../../world/world.types.js';
import { StepKind, type Step } from '../drill.js';
import { seaGolemDrill, type SeaGolemMemory } from '../sea-golem.drill.js';
import {
  ask,
  at,
  commandOf,
  cooldowns,
  later,
  ok,
  world,
} from './world-fixture.js';

const raid = (overrides: Partial<GuildRaid> = {}): Fact<GuildRaid> => ({
  value: {
    boss: '🗿 Морський Голем (тір 1)',
    hp: 15000,
    startsAt: later(-10),
    started: true,
    won: false,
    endedAt: null,
    ...overrides,
  },
  observedAt: later(-130),
  messageId: 'raid-1',
});

const withRaid = (
  guildRaid: Fact<GuildRaid> | null,
  overrides: Partial<PlayerWorld> = {},
): PlayerWorld => {
  const base = world(overrides);

  return world({ ...overrides, shared: { ...base.shared, guildRaid } });
};

const memory = (overrides: Partial<SeaGolemMemory> = {}): SeaGolemMemory => ({
  ...seaGolemDrill.initialMemory,
  ...overrides,
});

const step = (
  input: PlayerWorld,
  options: { memory?: SeaGolemMemory; startedAt?: Date } = {},
): Step =>
  ask(seaGolemDrill, {
    world: input,
    memory: options.memory,
    startedAt: options.startedAt ?? later(-60),
  });

describe('Sea golem', () => {
  test.each([
    [CurrentLocation.Mine, ResourcesCommands.Stop],
    [CurrentLocation.Meadow, ResourcesCommands.Stop],
    [CurrentLocation.Shore, FishingCommands.SAIL],
  ])('heads out from the %s first', (place, next) => {
    expect(commandOf(step(withRaid(null, { location: at(place) })))).toBe(next);
  });

  test('the main player summons the boss once at sea; others wait for it', () => {
    expect(commandOf(step(withRaid(null, { main: true })))).toBe(
      SocialCommands.RAID,
    );
    expect(step(withRaid(null))).toEqual({
      kind: StepKind.Wait,
      reason: 'Waiting for the raid summons',
      until: later(4 * 60),
    });
  });

  test('does not summon again after two tries', () => {
    expect(
      step(withRaid(null, { main: true }), { memory: memory({ summons: 2 }) })
        .kind,
    ).toBe(StepKind.Wait);
  });

  test('waits for the fight to start, then attacks in alternating texts', () => {
    // Until the start broadcast arrives, or 30 s past the announced start.
    for (const startsAt of [later(90), later(-10)]) {
      expect(step(withRaid(raid({ started: false, startsAt })))).toEqual({
        kind: StepKind.Wait,
        reason: '🗿 Морський Голем (тір 1) is on its way',
        until: new Date(startsAt.getTime() + 30_000),
      });
    }
    expect(
      commandOf(step(withRaid(raid({ started: false, startsAt: later(-30) })))),
    ).toBe(SocialCommands.ATTACK);

    const textOf = (attacks: number): string | undefined => {
      const next = step(withRaid(raid()), { memory: memory({ attacks }) });

      return next.kind === StepKind.Command ? next.request.text : undefined;
    };

    expect([textOf(0), textOf(1), textOf(2)]).toEqual([
      'атака',
      '!атака',
      'атака',
    ]);
  });

  test('waits out the attack cooldown', () => {
    expect(
      step(withRaid(raid(), { cooldowns: cooldowns({ attack: later(12) }) })),
    ).toEqual({
      kind: StepKind.Wait,
      reason: 'Attack cooldown',
      until: later(12),
    });
  });

  test('comes back after the raid ends, then finishes', () => {
    const won = raid({ won: true, endedAt: later(-5) });

    expect(commandOf(step(withRaid(won)))).toBe(FishingCommands.RETURN);
    expect(
      step(withRaid(won, { location: at(CurrentLocation.Shore) })).kind,
    ).toBe(StepKind.Done);
  });

  test('a raid that ended before the run started is not this run’s raid', () => {
    const old = raid({ won: true, endedAt: later(-120) });

    expect(commandOf(step(withRaid(old, { main: true })))).toBe(
      SocialCommands.RAID,
    );
  });

  test('gives up when no raid comes or the summons is refused', () => {
    expect(commandOf(step(withRaid(null), { startedAt: later(-5 * 60) }))).toBe(
      FishingCommands.RETURN,
    );
    expect(
      commandOf(
        step(withRaid(null, { main: true }), {
          memory: memory({ refused: true }),
        }),
      ),
    ).toBe(FishingCommands.RETURN);
  });

  test('counts summons and attacks and remembers a refusal', () => {
    const onResult = seaGolemDrill.onResult!;
    const input = withRaid(null);
    const refusal: CommandResult = {
      ok: false,
      executionId: 'execution',
      command: SocialCommands.RAID,
      request: { command: SocialCommands.RAID },
      reason: ResultReason.Refused,
      outcome: CommandOutcome.NotEnoughMembers,
    };

    expect(onResult(memory(), refusal, input)).toEqual(
      memory({ summons: 1, refused: true }),
    );
    expect(
      onResult(
        memory(),
        ok(SocialCommands.RAID, CommandOutcome.RaidSummoned),
        input,
      ),
    ).toEqual(memory({ summons: 1 }));
    expect(
      onResult(memory(), ok(SocialCommands.ATTACK, CommandOutcome.Hit), input),
    ).toEqual(memory({ attacks: 1 }));
  });
});
