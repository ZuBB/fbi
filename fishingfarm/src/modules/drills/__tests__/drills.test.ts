import { describe, expect, test } from 'bun:test';

import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { OthersCommands } from '../../../shared/protocol/commands/others.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import { SocialCommands } from '../../../shared/protocol/commands/social.js';
import {
  ResultReason,
  type CommandResult,
} from '../../command-slot/command-result.js';
import {
  CurrentLocation,
  FactName,
  Occupation,
  type Fact,
  type SharedWorld,
  type TwoDayEvent,
} from '../../world/world.types.js';
import { aggressiveFishingDrill } from '../aggressive-fishing.drill.js';
import { StepKind } from '../drill.js';
import {
  bankingDrill,
  expeditioningDrill,
  gardeningDrill,
} from '../empty.drills.js';
import { guildXpMiningDrill } from '../guild-xp-mining.drill.js';
import { initialDrill } from '../initial.drill.js';
import { intelligenceDrill } from '../intelligence.drill.js';
import { DRILLS, findDrill } from '../registry.js';
import { scoutingDrill } from '../scouting/scouting.drill.js';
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

const refused = (
  command: FishingCommands,
  reason = ResultReason.Timeout,
): CommandResult => ({
  ok: false,
  executionId: 'execution',
  command,
  request: { command },
  reason,
  outcome: null,
});

const observed = <T>(value: T, observedAt = NOW): Fact<T> => ({
  value,
  observedAt,
  messageId: 'event',
});

const withEvent = (
  twoDayEvent: Fact<TwoDayEvent | null> | null,
): SharedWorld => ({
  weather: observed(null),
  twoDayEvent,
});

describe('Initial', () => {
  test('always probes first, even with a fresh location', () => {
    expect(commandOf(ask(initialDrill))).toBe(FishingCommands.SAIL);
  });

  test.each([
    [CommandOutcome.Departed, true],
    [CommandOutcome.AlreadyAtSea, false],
    [CommandOutcome.InMine, false],
    [CommandOutcome.InMeadow, false],
  ])('a %s probe obliges a return: %s', (outcome, mustReturn) => {
    expect(
      initialDrill.onResult!(
        initialDrill.initialMemory,
        ok(FishingCommands.SAIL, outcome),
      ),
    ).toEqual({ probed: true, mustReturn });
  });

  test('returns only while the probe departure is still visible', () => {
    const memory = { probed: true, mustReturn: true };

    expect(commandOf(ask(initialDrill, { memory }))).toBe(
      FishingCommands.RETURN,
    );
    expect(
      commandOf(
        ask(initialDrill, {
          memory,
          world: world({ location: at(CurrentLocation.Shore) }),
        }),
      ),
    ).not.toBe(FishingCommands.RETURN);
  });

  test('asks only for information not observed since startup, then completes', () => {
    const memory = { probed: true, mustReturn: false };
    const missing = new Set([FactName.Boat, FactName.Profile]);
    const partial = world({ observedSince: (fact) => !missing.has(fact) });

    expect(commandOf(ask(initialDrill, { memory, world: partial }))).toBe(
      ProfileCommands.PROFILE,
    );
    expect(ask(initialDrill, { memory }).kind).toBe(StepKind.Done);
  });

  test('fails on any unsuccessful result and never resends', () => {
    expect(
      initialDrill.onResult!(
        initialDrill.initialMemory,
        refused(FishingCommands.SAIL),
      ),
    ).toEqual({
      failed: true,
      reason: 'sail: timeout',
    });
  });

  test('a restarted run keeps only the return obligation', () => {
    expect(initialDrill.inherit!({ probed: true, mustReturn: true })).toEqual({
      probed: false,
      mustReturn: true,
    });
  });
});

describe('Aggressive fishing', () => {
  test.each([
    [
      'sails from shore',
      world({ location: at(CurrentLocation.Shore) }),
      FishingCommands.SAIL,
    ],
    [
      'sells a full boat',
      world({ boat: { load: 110, capacity: 110, isFull: true } }),
      FishingCommands.RETURN,
    ],
    ['fishes when the rod is ready', world(), FishingCommands.FISHING],
  ])('%s', (_name, input, expected) => {
    expect(commandOf(ask(aggressiveFishingDrill, { world: input }))).toBe(
      expected,
    );
  });

  test('waits for the rod and for activities started by another drill', () => {
    expect(
      ask(aggressiveFishingDrill, {
        world: world({ cooldowns: cooldowns({ fishing: later(40) }) }),
      }),
    ).toEqual({
      kind: StepKind.Wait,
      reason: 'Rod cooldown',
      until: later(40),
    });
    expect(
      ask(aggressiveFishingDrill, {
        world: world({
          location: at(CurrentLocation.Mine),
          occupation: {
            kind: Occupation.Mining,
            endsAt: later(120),
            overdue: false,
          },
        }),
      }).kind,
    ).toBe(StepKind.Wait);
  });
});

describe('Guild XP mining', () => {
  test('runs ashore and walks its legs in order', () => {
    expect(commandOf(ask(guildXpMiningDrill))).toBe(FishingCommands.RETURN);

    const shore = world({ location: at(CurrentLocation.Shore) });
    const legs = [0, 1, 2, 3].map((leg) =>
      commandOf(ask(guildXpMiningDrill, { world: shore, memory: { leg } })),
    );

    expect(legs).toEqual([
      ResourcesCommands.Gather,
      FishingCommands.FISHING,
      ResourcesCommands.Dig,
      FishingCommands.FISHING,
    ]);
  });

  test('advances only when its own leg starts', () => {
    const onResult = guildXpMiningDrill.onResult!;

    expect(
      onResult(
        { leg: 0 },
        ok(ResourcesCommands.Gather, CommandOutcome.Started),
      ),
    ).toEqual({ leg: 1 });
    expect(
      onResult({ leg: 0 }, ok(FishingCommands.RETURN, CommandOutcome.Arrived)),
    ).toEqual({ leg: 0 });
    expect(
      onResult({ leg: 3 }, ok(FishingCommands.FISHING, CommandOutcome.Caught)),
    ).toEqual({ leg: 0 });
    expect(
      onResult(
        { leg: 1 },
        refused(FishingCommands.FISHING, ResultReason.Refused),
      ),
    ).toEqual({ leg: 1 });
  });

  test('waits for a resting tool', () => {
    const step = ask(guildXpMiningDrill, {
      world: world({
        location: at(CurrentLocation.Shore),
        cooldowns: cooldowns({ gather: later(44) }),
      }),
    });

    expect(step).toMatchObject({ kind: StepKind.Wait, until: later(44) });
  });
});

describe('Scouting', () => {
  const candidate = {
    id: 'spot-1',
    name: 'Крижане джерело',
    buffs: [{ type: 'cooldown' as const, value: 15 }],
    observedAt: new Date(NOW.getTime() - 25_000),
    expiresAt: later(155),
  };

  test('moves to a better spot at sea, once', () => {
    const input = world({
      scoutCandidate: candidate,
      cooldowns: cooldowns({ scout: later(200) }),
    });

    expect(ask(scoutingDrill, { world: input })).toMatchObject({
      kind: StepKind.Command,
      request: { command: SocialCommands.RELOCATE, candidateId: 'spot-1' },
    });
    expect(
      commandOf(
        ask(scoutingDrill, { world: input, memory: { relocatedTo: 'spot-1' } }),
      ),
    ).toBeNull();
  });

  test('defers a spot while ashore and gives the fishing command time first', () => {
    const ashore = world({
      scoutCandidate: candidate,
      location: at(CurrentLocation.Shore),
    });
    const fresh = world({ scoutCandidate: { ...candidate, observedAt: NOW } });

    expect(commandOf(ask(scoutingDrill, { world: ashore }))).toBe(
      SocialCommands.SCOUT,
    );
    expect(ask(scoutingDrill, { world: fresh })).toMatchObject({
      kind: StepKind.Wait,
      until: later(20),
    });
  });

  test('scouts when the cooldown has passed', () => {
    expect(commandOf(ask(scoutingDrill))).toBe(SocialCommands.SCOUT);
    expect(
      ask(scoutingDrill, {
        world: world({ cooldowns: cooldowns({ scout: later(60) }) }),
      }).kind,
    ).toBe(StepKind.Wait);
  });
});

describe('Intelligence', () => {
  test('refreshes stale buffs before the weather, but not the boat', () => {
    expect(
      commandOf(
        ask(intelligenceDrill, {
          world: world({ stale: { buffs: true, boat: true } }),
        }),
      ),
    ).toBe(ProfileCommands.BUFFS_ALL);
    expect(
      ask(intelligenceDrill, {
        world: world({ stale: { buffs: false, boat: true } }),
      }).kind,
    ).toBe(StepKind.Wait);
  });

  test('asks for weather at HH:00:20 after the last report', () => {
    expect(ask(intelligenceDrill)).toEqual({
      kind: StepKind.Wait,
      reason: 'Next weather report',
      until: new Date('2026-10-19T11:00:20.000Z'),
    });
    expect(
      commandOf(
        ask(intelligenceDrill, {
          world: world({ shared: { ...world().shared, weather: null } }),
        }),
      ),
    ).toBe(OthersCommands.WEATHER);
  });

  test('asks for the two-day event when none was reported', () => {
    expect(
      commandOf(
        ask(intelligenceDrill, { world: world({ shared: withEvent(null) }) }),
      ),
    ).toBe(OthersCommands.TWO_DAY_EVENT);
    expect(
      commandOf(
        ask(intelligenceDrill, {
          world: world({ shared: { ...withEvent(null), weather: null } }),
        }),
      ),
    ).toBe(OthersCommands.WEATHER);
  });

  test('asks for the next event a minute after the reported one ends', () => {
    expect(
      ask(intelligenceDrill, {
        world: world({
          shared: withEvent(
            observed({
              name: 'Штиль',
              endsAt: new Date('2026-10-19T10:45:00Z'),
            }),
          ),
        }),
      }),
    ).toEqual({
      kind: StepKind.Wait,
      reason: 'Next two-day event',
      until: new Date('2026-10-19T10:46:00.000Z'),
    });
    expect(
      commandOf(
        ask(intelligenceDrill, {
          world: world({
            shared: withEvent(
              observed(
                { name: 'Штиль', endsAt: later(-120) },
                new Date('2026-10-17T02:01:00Z'),
              ),
            ),
          }),
        }),
      ),
    ).toBe(OthersCommands.TWO_DAY_EVENT);
  });

  test('waits a minute after an answer that is already over or unreadable', () => {
    for (const value of [
      { name: 'Штиль' as const, endsAt: later(-90) },
      null,
    ]) {
      expect(
        ask(intelligenceDrill, {
          world: world({ shared: withEvent(observed(value, later(-20))) }),
        }),
      ).toEqual({
        kind: StepKind.Wait,
        reason: 'Next two-day event',
        until: later(40),
      });
      expect(
        commandOf(
          ask(intelligenceDrill, {
            world: world({ shared: withEvent(observed(value, later(-60))) }),
          }),
        ),
      ).toBe(OthersCommands.TWO_DAY_EVENT);
    }
  });
});

describe('catalog', () => {
  test('has the agreed drills and kinds', () => {
    expect(
      DRILLS.map((drill) => [drill.id, drill.kind, drill.implemented]),
    ).toEqual([
      ['initial', 'startup', true],
      ['aggressive-fishing', 'blocking', true],
      ['guild-xp-mining', 'blocking', true],
      ['scouting', 'nonblocking', true],
      ['intelligence', 'nonblocking', true],
      ['gardening', 'nonblocking', true],
      ['banking', 'nonblocking', true],
      ['expeditioning', 'nonblocking', false],
    ]);
    expect(findDrill('guild-xp-mining')).toBe(guildXpMiningDrill as never);
  });

  test('empty drills finish at once; expeditioning fails', () => {
    expect(ask(gardeningDrill).kind).toBe(StepKind.Done);
    expect(ask(bankingDrill).kind).toBe(StepKind.Done);
    expect(ask(expeditioningDrill).kind).toBe(StepKind.Fail);
  });
});
