import { describe, expect, test } from 'bun:test';

import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import type { Commands } from '../../../shared/protocol/commands/commands.js';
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
  type InventoryItem,
  type PlayerWorld,
  type SharedWorld,
  type TwoDayEvent,
} from '../../world/world.types.js';
import { aggressiveFishingDrill } from '../aggressive-fishing.drill.js';
import { StepKind, type Failure } from '../drill.js';
import { expeditioningDrill, gardeningDrill } from '../empty.drills.js';
import {
  guildXpMiningDrill,
  Stage,
  type GuildXpMiningMemory,
} from '../guild-xp-mining.drill.js';
import { initialDrill } from '../initial.drill.js';
import {
  intelligenceDrill,
  type IntelligenceMemory,
} from '../intelligence.drill.js';
import { AUTO_STARTED_DRILLS, DRILLS, findDrill } from '../registry.js';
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

const missedEvent = (reason = ResultReason.Timeout): CommandResult => ({
  ok: false,
  executionId: 'execution',
  command: OthersCommands.TWO_DAY_EVENT,
  request: { command: OthersCommands.TWO_DAY_EVENT },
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
  guildRaid: null,
  seaBoss: null,
});

const mainWorld = (overrides: Partial<PlayerWorld> = {}): PlayerWorld =>
  world({ main: true, ...overrides });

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
        world(),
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
        world(),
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

const shore = world({ location: at(CurrentLocation.Shore) });

const memory = (
  overrides: Partial<GuildXpMiningMemory> = {},
): GuildXpMiningMemory => ({
  ...guildXpMiningDrill.initialMemory,
  stage: Stage.Fish,
  ...overrides,
});

const items = (...entries: [string, string, number][]): InventoryItem[] =>
  entries.map(([id, name, quantity]) => ({
    id,
    name,
    quantity,
    category: null,
    epLevel: null,
  }));

const away = (overrides: Partial<PlayerWorld> = {}): PlayerWorld =>
  world({
    location: at(CurrentLocation.Mine),
    occupation: { kind: Occupation.Mining, endsAt: later(300), overdue: false },
    ...overrides,
  });

const onResult = (
  from: GuildXpMiningMemory,
  result: CommandResult,
  input: PlayerWorld = shore,
): GuildXpMiningMemory | Failure =>
  guildXpMiningDrill.onResult!(from, result, input);

const refusedWith = (
  command: Commands,
  outcome: CommandOutcome | null,
  reason = ResultReason.Refused,
): CommandResult => ({
  ok: false,
  executionId: 'execution',
  command,
  request: { command },
  reason,
  outcome,
});

const started = (command: Commands, when: Date): CommandResult => ({
  ...ok(command, CommandOutcome.Started),
  observedAt: when.toISOString(),
});

describe('Guild XP mining', () => {
  test('returns ashore first, then fishes without noting the inventory', () => {
    const initial = guildXpMiningDrill.initialMemory;

    expect(commandOf(ask(guildXpMiningDrill))).toBe(FishingCommands.RETURN);
    expect(commandOf(ask(guildXpMiningDrill, { world: shore }))).toBe(
      FishingCommands.FISHING,
    );
    expect(
      onResult(initial, ok(FishingCommands.RETURN, CommandOutcome.Arrived)),
    ).toEqual(initial);
    expect(
      onResult(initial, ok(FishingCommands.FISHING, CommandOutcome.Caught)),
    ).toEqual({ ...initial, stage: Stage.Activity, haul: [] });
  });

  test('fishes once the player is back and the rod is ready', () => {
    expect(
      commandOf(ask(guildXpMiningDrill, { memory: memory(), world: shore })),
    ).toBe(FishingCommands.FISHING);
    expect(
      ask(guildXpMiningDrill, {
        memory: memory(),
        world: world({
          location: at(CurrentLocation.Shore),
          cooldowns: cooldowns({ fishing: later(40) }),
        }),
      }),
    ).toMatchObject({ kind: StepKind.Wait, until: later(40) });
    expect(
      ask(guildXpMiningDrill, { memory: memory(), world: away() }),
    ).toMatchObject({ kind: StepKind.Wait, until: later(300) });
  });

  test.each([
    [
      'a catch',
      ok(FishingCommands.FISHING, CommandOutcome.Caught),
      Stage.Activity,
    ],
    [
      'a cursed catch',
      refusedWith(FishingCommands.FISHING, CommandOutcome.Muted),
      Stage.Activity,
    ],
    [
      'a resting rod',
      refusedWith(FishingCommands.FISHING, CommandOutcome.RodNotReady),
      Stage.Fish,
    ],
    [
      'a player still away',
      refusedWith(FishingCommands.FISHING, CommandOutcome.InMine),
      Stage.Fish,
    ],
    [
      'no answer',
      refusedWith(FishingCommands.FISHING, null, ResultReason.Timeout),
      Stage.Fish,
    ],
  ])('after %s the round moves to stage %s', (_name, result, stage) => {
    expect(onResult(memory(), result)).toMatchObject({ stage });
  });

  test('keeps the haul only of a trip this run started', () => {
    const tripStartedAt = later(-300).toISOString();
    const catchResult = ok(FishingCommands.FISHING, CommandOutcome.Caught);
    const loot = items(['coral_berry', 'Коралова ягода', 2]);
    const back = (observedAt: Date): PlayerWorld =>
      world({
        location: at(CurrentLocation.Shore),
        haul: { value: loot, observedAt, messageId: 'returned' },
      });

    expect(
      onResult(memory({ tripStartedAt }), catchResult, back(later(-1))),
    ).toMatchObject({ stage: Stage.Activity, haul: loot });
    // A return from before the trip started belongs to an older trip.
    expect(
      onResult(memory({ tripStartedAt }), catchResult, back(later(-400))),
    ).toMatchObject({ haul: [] });
    // Before this run started any trip, no return is its haul.
    expect(onResult(memory(), catchResult, back(later(-1)))).toMatchObject({
      haul: [],
    });
  });

  test('digs first, then gathers and digs in turn', () => {
    const first = memory({ stage: Stage.Activity });

    expect(
      commandOf(ask(guildXpMiningDrill, { memory: first, world: shore })),
    ).toBe(ResourcesCommands.Dig);

    // Without a haul to sell the round goes straight back to fishing.
    const second = onResult(
      first,
      started(ResourcesCommands.Dig, later(1)),
    ) as GuildXpMiningMemory;
    expect(second).toMatchObject({
      stage: Stage.Fish,
      activity: ResourcesCommands.Gather,
      rounds: 1,
      tripStartedAt: later(1).toISOString(),
    });

    const gathering = {
      ...second,
      stage: Stage.Activity,
      haul: items(['flint', 'Кремінь', 1]),
    };
    expect(
      commandOf(ask(guildXpMiningDrill, { memory: gathering, world: shore })),
    ).toBe(ResourcesCommands.Gather);
    expect(
      onResult(gathering, started(ResourcesCommands.Gather, later(2))),
    ).toMatchObject({
      stage: Stage.Inventory,
      activity: ResourcesCommands.Dig,
      rounds: 2,
    });
    expect(
      onResult(
        gathering,
        refusedWith(ResourcesCommands.Gather, CommandOutcome.ToolNotReady),
      ),
    ).toEqual(gathering);
  });

  test('waits for a resting tool', () => {
    const step = ask(guildXpMiningDrill, {
      memory: memory({ stage: Stage.Activity }),
      world: world({
        location: at(CurrentLocation.Shore),
        cooldowns: cooldowns({ dig: later(44) }),
      }),
    });

    expect(step).toMatchObject({ kind: StepKind.Wait, until: later(44) });
  });

  test('sells only what the trip brought, never more than the inventory holds', () => {
    const checking = memory({
      stage: Stage.Inventory,
      haul: items(
        ['coral_berry', 'Коралова ягода', 2],
        ['flint', 'Кремінь', 2],
        ['stone', 'камінь', 4],
        ['lotus', 'Лотос', 3],
      ),
    });
    // Own berries and garlic, a seed from scouting, a flint sold by hand,
    // and stone that never reaches the inventory.
    const report = away({
      inventory: observed(
        items(
          ['garlic', 'Часник', 16],
          ['coral_berry', 'Коралова ягода', 5],
          ['flint', 'Кремінь', 1],
          ['lotus', 'Лотос', 3],
          ['pumpkin_seed', 'Насіння гарбуза', 1],
        ),
      ),
    });

    expect(
      commandOf(ask(guildXpMiningDrill, { memory: checking, world: report })),
    ).toBe(ResourcesCommands.Inventory);

    const selling = onResult(
      checking,
      ok(ResourcesCommands.Inventory, CommandOutcome.Answered),
      report,
    ) as GuildXpMiningMemory;
    expect(selling).toMatchObject({ stage: Stage.Sell, haul: [] });
    // The one flint left is the one the inventory keeps.
    expect(selling.sales).toEqual([
      { id: 'coral_berry', name: 'Коралова ягода', quantity: 2 },
      { id: 'lotus', name: 'Лотос', quantity: 3 },
    ]);
    expect(
      ask(guildXpMiningDrill, { memory: selling, world: report }),
    ).toMatchObject({
      kind: StepKind.Command,
      request: {
        command: ResourcesCommands.Sell,
        args: ['коралова ягода', '2'],
      },
    });
  });

  test.each([
    ['above the one kept', 2, 3, 2],
    ['down to the one kept', 2, 2, 1],
    ['only the one kept', 1, 1, 0],
  ])('keeps one flint: %s', (_name, brought, held, expected) => {
    const selling = onResult(
      memory({
        stage: Stage.Inventory,
        haul: items(['flint', 'Кремінь', brought]),
      }),
      ok(ResourcesCommands.Inventory, CommandOutcome.Answered),
      away({ inventory: observed(items(['flint', 'Кремінь', held])) }),
    ) as GuildXpMiningMemory;

    expect(selling.sales).toEqual(
      expected > 0
        ? [{ id: 'flint', name: 'Кремінь', quantity: expected }]
        : [],
    );
  });

  test.each([
    ['above the limit', 3, 5, 2],
    ['at the limit', 2, 3, 0],
    ['own worms already above it', 2, 25, 2],
  ])(
    'keeps up to three worms as bait: %s',
    (_name, brought, held, expected) => {
      const selling = onResult(
        memory({
          stage: Stage.Inventory,
          haul: items(['worm', "Черв'як", brought]),
        }),
        ok(ResourcesCommands.Inventory, CommandOutcome.Answered),
        away({ inventory: observed(items(['worm', "Черв'як", held])) }),
      ) as GuildXpMiningMemory;

      expect(selling.sales).toEqual(
        expected > 0
          ? [{ id: 'worm', name: "Черв'як", quantity: expected }]
          : [],
      );
    },
  );

  test('sells each item in turn, then goes fishing', () => {
    const selling = memory({
      stage: Stage.Sell,
      sales: [
        { id: 'lotus', name: 'Лотос', quantity: 2 },
        { id: 'flint', name: 'Кремінь', quantity: 1 },
      ],
    });
    const last = onResult(
      selling,
      ok(ResourcesCommands.Sell, CommandOutcome.Sold),
    ) as GuildXpMiningMemory;

    expect(
      ask(guildXpMiningDrill, { memory: last, world: away() }),
    ).toMatchObject({ request: { args: ['кремінь', '1'] } });

    const done = onResult(
      last,
      ok(ResourcesCommands.Sell, CommandOutcome.Sold),
    ) as GuildXpMiningMemory;
    expect(
      commandOf(ask(guildXpMiningDrill, { memory: done, world: shore })),
    ).toBe(FishingCommands.FISHING);
  });

  test('keeps what the market refuses and carries an unanswered sale over', () => {
    const worm = { id: 'worm', name: "Черв'як", quantity: 2 };
    const selling = memory({
      stage: Stage.Sell,
      sales: [worm, { id: 'lotus', name: 'Лотос', quantity: 2 }],
    });

    expect(
      onResult(
        selling,
        refusedWith(ResourcesCommands.Sell, CommandOutcome.UnknownGoods),
      ),
    ).toMatchObject({
      sales: [{ id: 'lotus' }],
      leftover: [],
      unsellable: ['worm'],
    });
    expect(
      onResult(
        selling,
        refusedWith(ResourcesCommands.Sell, CommandOutcome.NotEnough),
      ),
    ).toMatchObject({ sales: [{ id: 'lotus' }], leftover: [], unsellable: [] });

    // A message the game never saw is sold again next round; the round goes on.
    for (const reason of [
      ResultReason.Uncertain,
      ResultReason.Timeout,
      ResultReason.NotSent,
    ]) {
      expect(
        onResult(selling, refusedWith(ResourcesCommands.Sell, null, reason)),
      ).toMatchObject({ sales: [{ id: 'lotus' }], leftover: [worm] });
    }

    // A reply that a hand-typed command could also explain most likely sold it.
    expect(
      onResult(
        selling,
        refusedWith(
          ResourcesCommands.Sell,
          CommandOutcome.Sold,
          ResultReason.Ambiguous,
        ),
      ),
    ).toMatchObject({ sales: [{ id: 'lotus' }], leftover: [] });

    const keeping = memory({
      stage: Stage.Inventory,
      haul: items(['worm', "Черв'як", 3]),
      unsellable: ['worm'],
    });
    expect(
      onResult(
        keeping,
        ok(ResourcesCommands.Inventory, CommandOutcome.Answered),
        away({ inventory: observed(items(['worm', "Черв'як", 20])) }),
      ),
    ).toMatchObject({ sales: [] });
  });

  test('sells what an earlier round carried over together with the next haul', () => {
    const leftover = [
      { id: 'coral_berry', name: 'Коралова ягода', quantity: 2 },
      { id: 'flint', name: 'Кремінь', quantity: 1 },
    ];

    // Even a trip that brought nothing checks the inventory for the leftover.
    expect(
      onResult(
        memory({ stage: Stage.Activity, leftover }),
        started(ResourcesCommands.Dig, later(1)),
      ),
    ).toMatchObject({ stage: Stage.Inventory });

    const selling = onResult(
      memory({
        stage: Stage.Inventory,
        haul: items(['coral_berry', 'Коралова ягода', 1]),
        leftover,
      }),
      ok(ResourcesCommands.Inventory, CommandOutcome.Answered),
      // The flint is gone by hand, so only the berries are sold.
      away({
        inventory: observed(items(['coral_berry', 'Коралова ягода', 5])),
      }),
    ) as GuildXpMiningMemory;

    expect(selling).toMatchObject({ leftover: [], haul: [] });
    expect(selling.sales).toEqual([
      { id: 'coral_berry', name: 'Коралова ягода', quantity: 3 },
    ]);
  });

  test.each([Stage.Fish, Stage.Activity, Stage.Inventory, Stage.Sell])(
    'stops with an alarm when it finds the player at sea in stage %s',
    (stage) => {
      const step = ask(guildXpMiningDrill, {
        memory: memory({
          stage,
          sales: [{ id: 'lotus', name: 'Лотос', quantity: 1 }],
        }),
      });

      expect(step).toMatchObject({ kind: StepKind.Fail });
      expect(step.kind === StepKind.Fail && step.reason).toContain('AT SEA');
    },
  );

  test('a run saved by an older version carries on with defaults', () => {
    const baseline = { stage: 'baseline', baseline: { lotus: 8 } } as never;
    expect(
      commandOf(ask(guildXpMiningDrill, { memory: baseline, world: shore })),
    ).toBe(FishingCommands.FISHING);

    const digging = {
      stage: Stage.Activity,
      activity: ResourcesCommands.Dig,
      rounds: 3,
      sales: [],
      unsellable: [],
    } as never;
    expect(
      onResult(digging, started(ResourcesCommands.Dig, later(1))),
    ).toMatchObject({ stage: Stage.Fish, rounds: 4, haul: [] });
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

  test('keeps scouting when fishing already sits at its minimum cooldown', () => {
    const input = (locationCooldownCap: number): PlayerWorld =>
      world({
        scoutCandidate: candidate,
        activeSpot: {
          kind: 'active',
          startedAt: '2026-10-19T10:00:00.000Z',
          buffs: [{ type: 'rareness', value: 10 }],
        },
        locationCooldownCap,
      });

    expect(commandOf(ask(scoutingDrill, { world: input(80) }))).toBe(
      SocialCommands.RELOCATE,
    );
    expect(commandOf(ask(scoutingDrill, { world: input(0) }))).toBe(
      SocialCommands.SCOUT,
    );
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
  test('leaves weather and the event to the main player', () => {
    const due = { ...withEvent(null), weather: null };

    expect(ask(intelligenceDrill, { world: world({ shared: due }) })).toEqual({
      kind: StepKind.Wait,
      reason: 'Main player asks for weather and events',
      until: undefined,
    });
    expect(
      commandOf(
        ask(intelligenceDrill, {
          world: world({ shared: due, stale: { buffs: true, profile: false } }),
        }),
      ),
    ).toBe(ProfileCommands.BUFFS_ALL);
  });

  test('refreshes stale buffs before the weather', () => {
    expect(
      commandOf(
        ask(intelligenceDrill, {
          world: mainWorld({ stale: { buffs: true, profile: false } }),
        }),
      ),
    ).toBe(ProfileCommands.BUFFS_ALL);
    expect(ask(intelligenceDrill, { world: mainWorld() }).kind).toBe(
      StepKind.Wait,
    );
  });

  describe('a profile made stale by a quest, an achievement or the like', () => {
    const stale = { buffs: false, profile: true };
    const missedProfile: CommandResult = {
      ok: false,
      executionId: 'execution',
      command: ProfileCommands.PROFILE,
      request: { command: ProfileCommands.PROFILE },
      reason: ResultReason.Timeout,
      outcome: null,
    };
    const afterMisses = (count: number): IntelligenceMemory => {
      let state = intelligenceDrill.initialMemory;

      for (let miss = 0; miss < count; miss += 1) {
        state = intelligenceDrill.onResult!(
          state,
          missedProfile,
          world(),
        ) as IntelligenceMemory;
      }

      return state;
    };

    test('is asked on every player, after stale buffs', () => {
      for (const player of [world({ stale }), mainWorld({ stale })]) {
        expect(ask(intelligenceDrill, { world: player })).toEqual({
          kind: StepKind.Command,
          request: { command: ProfileCommands.PROFILE },
          reason: 'XP may have changed unseen',
        });
      }
      expect(
        commandOf(
          ask(intelligenceDrill, {
            world: world({ stale: { buffs: true, profile: true } }),
          }),
        ),
      ).toBe(ProfileCommands.BUFFS_ALL);
    });

    test('waits twice as long after every missed reply, up to half an hour', () => {
      const waits = [1, 2, 3, 4, 5, 6, 7].map((misses) =>
        ask(intelligenceDrill, {
          world: world({ stale }),
          memory: afterMisses(misses),
        }),
      );

      expect(waits.map((step) => step.kind)).toEqual(
        Array(7).fill(StepKind.Wait),
      );
      expect(
        waits.map((step) => (step.kind === StepKind.Wait ? step.until : null)),
      ).toEqual(
        [60, 120, 240, 480, 960, 1800, 1800].map((seconds) => later(seconds)),
      );
    });

    test('lets the main player wake for the retry before the weather', () => {
      expect(
        ask(intelligenceDrill, {
          world: mainWorld({ stale }),
          memory: afterMisses(1),
        }),
      ).toEqual({
        kind: StepKind.Wait,
        reason: 'Profile after a missed reply',
        until: later(60),
      });
    });

    test('forgets the misses once a profile is answered', () => {
      expect(
        intelligenceDrill.onResult!(
          afterMisses(3),
          ok(ProfileCommands.PROFILE, CommandOutcome.Answered),
          world(),
        ),
      ).toEqual(intelligenceDrill.initialMemory);
    });
  });

  test('asks for weather at HH:00:20 after the last report', () => {
    expect(ask(intelligenceDrill, { world: mainWorld() })).toEqual({
      kind: StepKind.Wait,
      reason: 'Next weather report',
      until: new Date('2026-10-19T11:00:20.000Z'),
    });
    expect(
      commandOf(
        ask(intelligenceDrill, {
          world: mainWorld({
            shared: { ...mainWorld().shared, weather: null },
          }),
        }),
      ),
    ).toBe(OthersCommands.WEATHER);
  });

  test('asks for the two-day event when none was reported', () => {
    expect(
      commandOf(
        ask(intelligenceDrill, {
          world: mainWorld({ shared: withEvent(null) }),
        }),
      ),
    ).toBe(OthersCommands.TWO_DAY_EVENT);
    expect(
      commandOf(
        ask(intelligenceDrill, {
          world: mainWorld({ shared: { ...withEvent(null), weather: null } }),
        }),
      ),
    ).toBe(OthersCommands.WEATHER);
  });

  test('asks for the next event a minute after the reported one ends', () => {
    expect(
      ask(intelligenceDrill, {
        world: mainWorld({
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
          world: mainWorld({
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
          world: mainWorld({ shared: withEvent(observed(value, later(-20))) }),
        }),
      ).toEqual({
        kind: StepKind.Wait,
        reason: 'Next two-day event',
        until: later(40),
      });
      expect(
        commandOf(
          ask(intelligenceDrill, {
            world: mainWorld({
              shared: withEvent(observed(value, later(-60))),
            }),
          }),
        ),
      ).toBe(OthersCommands.TWO_DAY_EVENT);
    }
  });

  describe('after event asks that bring no report back', () => {
    // An unrecognized reply leaves the ended event in the world.
    const ended = mainWorld({
      shared: withEvent(
        observed({ name: 'Повний місяць', endsAt: later(-600) }, later(-600)),
      ),
    });
    const afterMiss = (
      state: IntelligenceMemory,
      result = missedEvent(),
    ): IntelligenceMemory =>
      intelligenceDrill.onResult!(state, result, ended) as IntelligenceMemory;

    test('waits twice as long after every miss, up to half an hour', () => {
      let state = intelligenceDrill.initialMemory;
      const waits: Array<Date | undefined> = [];

      expect(commandOf(ask(intelligenceDrill, { world: ended }))).toBe(
        OthersCommands.TWO_DAY_EVENT,
      );
      for (let miss = 0; miss < 7; miss += 1) {
        state = afterMiss(state);
        const step = ask(intelligenceDrill, { world: ended, memory: state });
        waits.push(step.kind === StepKind.Wait ? step.until : undefined);
      }

      expect(waits).toEqual(
        [60, 120, 240, 480, 960, 1800, 1800].map((seconds) => later(seconds)),
      );
    });

    test('also waits when no event was reported at all', () => {
      expect(
        ask(intelligenceDrill, {
          world: mainWorld({ shared: withEvent(null) }),
          memory: afterMiss(intelligenceDrill.initialMemory),
        }),
      ).toEqual({
        kind: StepKind.Wait,
        reason: 'Next two-day event',
        until: later(60),
      });
    });

    test('forgets the misses once an ask is answered', () => {
      const state = afterMiss(afterMiss(intelligenceDrill.initialMemory));

      expect(
        afterMiss(
          state,
          ok(OthersCommands.TWO_DAY_EVENT, CommandOutcome.Answered),
        ),
      ).toEqual(intelligenceDrill.initialMemory);
      expect(
        afterMiss(state, ok(OthersCommands.WEATHER, CommandOutcome.Answered)),
      ).toBe(state);
    });

    test('reads the empty memory of runs saved before the backoff', () => {
      const saved = {} as IntelligenceMemory;

      expect(
        commandOf(ask(intelligenceDrill, { world: ended, memory: saved })),
      ).toBe(OthersCommands.TWO_DAY_EVENT);
      expect(afterMiss(saved, missedEvent(ResultReason.Uncertain))).toEqual({
        eventMisses: 1,
        eventRetryAt: later(60).toISOString(),
        profileMisses: 0,
        profileRetryAt: null,
      });
    });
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
      ['active-mining', 'blocking', true],
      ['active-gathering', 'blocking', true],
      ['sea-golem', 'blocking', true],
      ['scouting', 'nonblocking', true],
      ['intelligence', 'nonblocking', true],
      ['dailies', 'nonblocking', true],
      ['sea-boss', 'nonblocking', true],
      ['gardening', 'nonblocking', false],
      ['banking', 'nonblocking', true],
      ['expeditioning', 'nonblocking', false],
      ['equipment-bump', 'nonblocking', false],
      ['boat-bump', 'nonblocking', false],
    ]);
    expect(findDrill('guild-xp-mining')).toBe(guildXpMiningDrill as never);
  });

  test('starts every implemented background drill by itself', () => {
    expect(AUTO_STARTED_DRILLS.map((drill) => drill.id)).toEqual([
      'scouting',
      'intelligence',
      'dailies',
      'sea-boss',
      'banking',
    ]);
  });

  test('empty drills finish at once; expeditioning fails', () => {
    expect(ask(gardeningDrill).kind).toBe(StepKind.Done);
    expect(ask(expeditioningDrill).kind).toBe(StepKind.Fail);
  });
});
