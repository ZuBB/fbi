import { describe, expect, test } from 'bun:test';

import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import { SocialCommands } from '../../../shared/protocol/commands/social.js';
import { ResultReason } from '../../command-slot/command-result.js';
import {
  CurrentLocation,
  type Fact,
  type PlayerWorld,
  type SeaBoss,
} from '../../world/world.types.js';
import { DrillPhase, StepKind } from '../drill.js';
import { seaBossDrill, type SeaBossMemory } from '../sea-boss.drill.js';
import {
  ask,
  at,
  commandOf,
  cooldowns,
  later,
  NOW,
  ok,
  world,
} from './world-fixture.js';

const BOSS_ID = 'boss-1';

const boss = (endedAt: Date | null = null): Fact<SeaBoss> => ({
  value: {
    name: 'Гігантський Восьминіг',
    hp: 3000,
    fleesAt: later(15 * 60),
    endedAt,
  },
  observedAt: NOW,
  messageId: BOSS_ID,
});

const withBoss = (
  seaBoss: Fact<SeaBoss> | null,
  overrides: Partial<PlayerWorld> = {},
): PlayerWorld => {
  const base = world(overrides);

  return world({ ...overrides, shared: { ...base.shared, seaBoss } });
};

const joined: SeaBossMemory = {
  joined: BOSS_ID,
  attacks: 0,
  quietUntil: null,
};

const claims = (
  input: PlayerWorld,
  memory = seaBossDrill.initialMemory,
): boolean | undefined =>
  seaBossDrill.claimsAvatar?.({
    world: input,
    memory,
    run: { id: 'run', startedAt: NOW, phase: DrillPhase.Loop },
    now: NOW,
  });

describe('Sea boss', () => {
  test('waits without claiming the player while no boss is up', () => {
    const input = withBoss(null);

    expect(ask(seaBossDrill, { world: input }).kind).toBe(StepKind.Wait);
    expect(claims(input)).toBe(false);
  });

  test.each([
    [CurrentLocation.Mine, ResourcesCommands.Stop],
    [CurrentLocation.Meadow, ResourcesCommands.Stop],
    [CurrentLocation.Shore, FishingCommands.SAIL],
    [CurrentLocation.Sea, SocialCommands.ATTACK],
  ])('claims the player and goes for the boss from the %s', (place, next) => {
    const input = withBoss(boss(), { location: at(place) });

    expect(claims(input)).toBe(true);
    expect(commandOf(ask(seaBossDrill, { world: input }))).toBe(next);
  });

  test('alternates the attack text so Twitch never sees the same line twice', () => {
    const input = withBoss(boss());
    const textOf = (attacks: number): string | undefined => {
      const step = ask(seaBossDrill, {
        world: input,
        memory: { ...joined, attacks },
      });

      return step.kind === StepKind.Command ? step.request.text : undefined;
    };

    expect([textOf(0), textOf(1), textOf(2)]).toEqual([
      'атака',
      '!атака',
      'атака',
    ]);
  });

  test('waits out the attack cooldown', () => {
    const step = ask(seaBossDrill, {
      world: withBoss(boss(), { cooldowns: cooldowns({ attack: later(12) }) }),
    });

    expect(step).toEqual({
      kind: StepKind.Wait,
      reason: 'Attack cooldown',
      until: later(12),
    });
  });

  test('brings the player back once the boss it fought is gone', () => {
    const input = withBoss(boss(later(-10)));

    expect(claims(input, joined)).toBe(true);
    expect(commandOf(ask(seaBossDrill, { world: input, memory: joined }))).toBe(
      FishingCommands.RETURN,
    );
  });

  test.each([
    ['it did not go out for this boss', withBoss(boss(later(-10))), null],
    [
      'the player is ashore already',
      withBoss(boss(later(-10)), { location: at(CurrentLocation.Shore) }),
      BOSS_ID,
    ],
    ['the boss ended long ago', withBoss(boss(later(-6 * 60))), BOSS_ID],
  ])('lets go when %s', (_case, input, joinedId) => {
    const memory = { ...joined, joined: joinedId };

    expect(claims(input, memory)).toBe(false);
    expect(ask(seaBossDrill, { world: input, memory }).kind).toBe(
      StepKind.Wait,
    );
  });

  test('remembers the boss it went out for and counts attacks', () => {
    const onResult = seaBossDrill.onResult!;
    const fighting = withBoss(boss());

    expect(
      onResult(
        seaBossDrill.initialMemory,
        ok(FishingCommands.SAIL, CommandOutcome.Departed),
        fighting,
      ),
    ).toEqual(joined);
    expect(
      onResult(joined, ok(SocialCommands.ATTACK, CommandOutcome.Hit), fighting),
    ).toEqual({ ...joined, attacks: 1 });
    expect(
      onResult(
        joined,
        ok(FishingCommands.RETURN, CommandOutcome.Arrived),
        withBoss(boss(later(-10))),
      ),
    ).toEqual({ ...joined, joined: null });
  });

  test('waits one attack cooldown after the game says there is no boss', () => {
    const fighting = withBoss(boss());
    const memory = seaBossDrill.onResult!(
      joined,
      {
        ok: false,
        executionId: 'execution',
        command: SocialCommands.ATTACK,
        request: { command: SocialCommands.ATTACK },
        reason: ResultReason.Refused,
        outcome: CommandOutcome.NoBoss,
      },
      fighting,
    ) as SeaBossMemory;

    expect(memory.quietUntil).toBe(later(20).toISOString());
    expect(claims(fighting, memory)).toBe(true);
    expect(ask(seaBossDrill, { world: fighting, memory })).toEqual({
      kind: StepKind.Wait,
      reason: 'The game said there is no boss',
      until: later(20),
    });
    expect(
      seaBossDrill.onResult!(
        memory,
        ok(SocialCommands.ATTACK, CommandOutcome.Hit),
        fighting,
      ),
    ).toMatchObject({ quietUntil: null });
  });
});
