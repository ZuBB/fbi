import { describe, expect, test } from 'bun:test';

import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import type { Commands } from '../../../shared/protocol/commands/commands.js';
import { ExpeditionCommands } from '../../../shared/protocol/commands/expedition.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import {
  ExpeditionId,
  ExpeditioningGoal,
  type ExpeditioningOptions,
} from '../../../shared/protocol/expeditions.js';
import {
  ResultReason,
  type CommandResult,
} from '../../command-slot/command-result.js';
import {
  CurrentLocation,
  ExpeditionStatus,
  GoodsCategory,
  type ExpeditionState,
  type Fact,
  type InventoryItem,
  type PlayerWorld,
  type ProfileFact,
} from '../../world/world.types.js';
import {
  DrillPhase,
  isFailure,
  StepKind,
  type Failure,
  type Step,
} from '../drill.js';
import { expeditioningDrill } from '../expeditioning/expeditioning.drill.js';
import {
  memoryFor,
  type ExpeditioningMemory,
} from '../expeditioning/memory.js';
import { DEFAULT_OPTIONS } from '../expeditioning/options.js';
import { at, NOW, world } from './world-fixture.js';

const MINUTE_MS = 60_000;
const shifted = (ms: number): Date => new Date(NOW.getTime() + ms);

const fact = <T>(value: T, observedAt = NOW, messageId = 'reply'): Fact<T> => ({
  value,
  observedAt,
  messageId,
});

const profile = (level: number, extendedPrestigeLevel = 0): Fact<ProfileFact> =>
  fact(
    { level, prestigeLevel: 23, extendedPrestigeLevel, xp: null },
    NOW,
    'profile',
  );

const good = (
  id: string,
  name: string,
  quantity: number,
  category: GoodsCategory | null,
  epLevel: number | null = null,
): InventoryItem => ({ id, name, quantity, category, epLevel });

const CRYSTAL = (quantity: number): InventoryItem =>
  good('jungle_crystal', 'Кристал Джунглів', quantity, GoodsCategory.Artifact);

const IDLE: ExpeditionState = {
  status: ExpeditionStatus.Idle,
  expedition: null,
  endsAt: null,
  cooldownUntil: null,
  collectedAt: null,
  voided: false,
};

const expedition = (
  state: Partial<ExpeditionState> = {},
  messageId = 'status',
): Fact<ExpeditionState> => fact({ ...IDLE, ...state }, NOW, messageId);

const READY = expedition({
  status: ExpeditionStatus.Ready,
  expedition: ExpeditionId.Jungle,
});

// A level 10 player ashore, idle, with a fresh inventory of 100 of 270.
const playerWorld = (
  overrides: Partial<PlayerWorld> = {},
  items: InventoryItem[] = [],
  space = { used: 100, total: 270 },
): PlayerWorld =>
  world({
    location: at(CurrentLocation.Shore),
    profile: profile(10),
    expedition: expedition(),
    inventory: fact(items, NOW, 'inventory'),
    inventorySpace: fact(space, NOW, 'inventory'),
    ...overrides,
  });

const memoryWith = (
  options: Partial<ExpeditioningOptions> = {},
  rest: Partial<ExpeditioningMemory> = {},
): ExpeditioningMemory => ({
  ...memoryFor({ ...DEFAULT_OPTIONS, ...options }),
  ...rest,
});

const context = (input: {
  world?: PlayerWorld;
  memory?: ExpeditioningMemory;
}): Parameters<typeof expeditioningDrill.loop>[0] => ({
  world: input.world ?? playerWorld(),
  memory: input.memory ?? expeditioningDrill.initialMemory,
  run: { id: 'run', startedAt: NOW, phase: DrillPhase.Loop },
  now: NOW,
});

const step = (
  input: { world?: PlayerWorld; memory?: ExpeditioningMemory } = {},
): Step => expeditioningDrill.loop(context(input));

const claims = (
  input: { world?: PlayerWorld; memory?: ExpeditioningMemory } = {},
): boolean => expeditioningDrill.claimsAvatar?.(context(input)) ?? false;

// 'expedition-launch Джунглі': the command and its words.
const sent = (value: Step): string | null =>
  value.kind === StepKind.Command
    ? [value.request.command, ...(value.request.args ?? [])].join(' ')
    : null;

const reasonOf = (value: Step): string | undefined =>
  value.kind === StepKind.Done ? undefined : value.reason;

const untilOf = (value: Step): Date | undefined =>
  value.kind === StepKind.Wait ? value.until : undefined;

const result = (
  command: Commands,
  outcome: CommandOutcome | null,
  options: { reason?: ResultReason; messageId?: string; args?: string[] } = {},
): CommandResult => {
  const shared = {
    executionId: 'execution',
    command,
    request: { command, args: options.args },
    messageId: options.messageId,
  };

  return options.reason
    ? { ...shared, ok: false, reason: options.reason, outcome }
    : { ...shared, ok: true, outcome: outcome ?? CommandOutcome.Answered };
};

const after = (
  memory: ExpeditioningMemory,
  value: CommandResult,
  seen: PlayerWorld = playerWorld(),
): ExpeditioningMemory | Failure => {
  const next = expeditioningDrill.onResult?.(memory, value, seen);

  if (!next) {
    throw new Error('Expeditioning has no onResult');
  }

  return next;
};

const configure = (options: unknown): ExpeditioningMemory | Failure => {
  const memory = expeditioningDrill.configure?.(options);

  if (!memory) {
    throw new Error('Expeditioning takes no options');
  }

  return memory;
};

const LAUNCH = ExpeditionCommands.LAUNCH;

describe('expeditioning options', () => {
  test('defaults to the drill picking, until the next level', () => {
    expect(configure(undefined)).toEqual(memoryFor(DEFAULT_OPTIONS));
    expect(DEFAULT_OPTIONS).toEqual({
      expedition: null,
      until: { kind: ExpeditioningGoal.NextLevel },
    });
  });

  test('takes a named expedition and a count', () => {
    expect(
      configure({ expedition: 'ruins', until: { kind: 'count', count: 3 } }),
    ).toMatchObject({
      options: {
        expedition: ExpeditionId.Ruins,
        until: { kind: ExpeditioningGoal.Count, count: 3 },
      },
      launched: 0,
      collected: 0,
    });
    expect(configure({ until: { kind: 'stopped' } })).toMatchObject({
      options: { expedition: null, until: { kind: 'stopped' } },
    });
  });

  test('refuses what it cannot run', () => {
    expect(configure({ expedition: 'moon' })).toEqual({
      failed: true,
      reason: 'Unknown expedition: "moon"',
    });
    expect(configure({ until: { kind: 'count', count: 0 } })).toEqual({
      failed: true,
      reason: 'The count must be a whole number above 0: 0',
    });
    expect(configure({ until: { kind: 'forever' } })).toMatchObject({
      failed: true,
    });
    expect(configure('ruins')).toMatchObject({ failed: true });
  });
});

describe('expeditioning asks first', () => {
  test('reads the level, also after a level-up', () => {
    expect(sent(step({ world: playerWorld({ profile: null }) }))).toBe(
      ProfileCommands.PROFILE,
    );
    expect(
      sent(
        step({
          world: playerWorld({ stale: { buffs: false, profile: true } }),
        }),
      ),
    ).toBe(ProfileCommands.PROFILE);
  });

  test('asks the status when unknown, or after an unclear launch', () => {
    expect(sent(step({ world: playerWorld({ expedition: null }) }))).toBe(
      ExpeditionCommands.STATUS,
    );
    expect(sent(step({ memory: memoryWith({}, { launchUnsure: true }) }))).toBe(
      ExpeditionCommands.STATUS,
    );
  });

  test('waits after a miss', () => {
    const retryAt = shifted(2 * MINUTE_MS);
    const value = step({
      memory: memoryWith(
        {},
        {
          misses: 2,
          missed: 'expedition-status',
          retryAt: retryAt.toISOString(),
        },
      ),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(untilOf(value)).toEqual(retryAt);
    expect(reasonOf(value)).toBe(
      'No usable answer to expedition-status; asking again',
    );
  });
});

describe('expeditioning refuses what can never work', () => {
  test('below level 10', () => {
    expect(step({ world: playerWorld({ profile: profile(9) }) })).toEqual({
      kind: StepKind.Fail,
      reason: 'Expeditions open at level 10; the player is level 9',
    });
  });

  test('a named expedition not open yet', () => {
    expect(
      step({
        world: playerWorld({ profile: profile(11) }),
        memory: memoryWith({ expedition: ExpeditionId.Ruins }),
      }),
    ).toEqual({
      kind: StepKind.Fail,
      reason: 'Руїни opens at level 12; the player is level 11',
    });
    expect(
      step({
        world: playerWorld({ profile: profile(14) }),
        memory: memoryWith({ expedition: ExpeditionId.Abyss }),
      }),
    ).toEqual({
      kind: StepKind.Fail,
      reason: 'Безодня needs an extended prestige',
    });
  });

  test('the next level as the goal with nothing to compare against', () => {
    expect(
      reasonOf(step({ world: playerWorld({ profile: profile(10, 1) }) })),
    ).toContain('What level 11 needs after an extended prestige is unknown');
    expect(step({ world: playerWorld({ profile: profile(15) }) })).toEqual({
      kind: StepKind.Fail,
      reason: 'The guide lists no expedition goods for level 16',
    });
  });
});

describe('expeditioning picks', () => {
  test('the first expedition that brings what the next level lacks', () => {
    const value = step({ world: playerWorld({}, [CRYSTAL(1)]) });

    expect(sent(value)).toBe(`${LAUNCH} Джунглі`);
    expect(reasonOf(value)).toBe(
      'Launch Джунглі: the next level lacks 💎Кристал Джунглів ×2',
    );
    expect(sent(step({ world: playerWorld({ profile: profile(12) }) }))).toBe(
      `${LAUNCH} Руїни`,
    );
  });

  test('the highest one with known loot when nothing is lacking', () => {
    const stopped = memoryWith({
      until: { kind: ExpeditioningGoal.Stopped },
    });

    expect(
      sent(
        step({
          world: playerWorld({ profile: profile(11) }, [CRYSTAL(3)]),
          memory: memoryWith({ until: { kind: ExpeditioningGoal.Stopped } }),
        }),
      ),
    ).toBe(`${LAUNCH} Печери`);
    // Needs after an extended prestige are unknown, and the abyss is never
    // picked: its argument is a guess.
    expect(
      sent(
        step({
          world: playerWorld({ profile: profile(14, 1) }),
          memory: stopped,
        }),
      ),
    ).toBe(`${LAUNCH} Вулкан`);
  });

  test('by what `!рівень` said over the guide', () => {
    const told = (
      level: number,
      need: Record<string, number>,
    ): PlayerWorld['levelGoods'] => fact({ level, need }, NOW, 'level-goods');

    // The guide says level 13 needs the ruins' goods.
    expect(
      sent(
        step({
          world: playerWorld({
            profile: profile(12),
            levelGoods: told(13, { cave_diamond: 1 }),
          }),
        }),
      ),
    ).toBe(`${LAUNCH} Печери`);
    // After an extended prestige only `!рівень` knows the needs.
    expect(
      sent(
        step({
          world: playerWorld({
            profile: profile(10, 1),
            levelGoods: told(11, { jungle_crystal: 1 }),
          }),
        }),
      ),
    ).toBe(`${LAUNCH} Джунглі`);
  });

  test('a named one, even when it brings none of what is lacking', () => {
    const value = step({
      memory: memoryWith({ expedition: ExpeditionId.Jungle }),
      world: playerWorld({ profile: profile(11) }),
    });

    expect(sent(value)).toBe(`${LAUNCH} Джунглі`);
    expect(reasonOf(value)).toBe(
      'Launch Джунглі: it brings none of what the next level lacks (💠Печерний діамант ×2, 🪨Сталактит ×5); those must come from elsewhere',
    );
  });
});

describe('expeditioning launches', () => {
  test('ashore, claiming the player', () => {
    expect(sent(step())).toBe(`${LAUNCH} Джунглі`);
    expect(claims()).toBe(true);
  });

  test('at sea, by bringing the player back', () => {
    const sea = playerWorld({ location: at(CurrentLocation.Sea) });

    expect(sent(step({ world: sea }))).toBe(FishingCommands.RETURN);
    expect(claims({ world: sea })).toBe(true);
  });

  test('not from the mine: the trip ends first', () => {
    const value = step({
      world: playerWorld({ location: at(CurrentLocation.Mine) }),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(reasonOf(value)).toContain('waiting for the shore');
  });

  test('once the cooldown is over', () => {
    const cooldownUntil = shifted(20 * MINUTE_MS);
    const value = step({
      world: playerWorld({ expedition: expedition({ cooldownUntil }) }),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(untilOf(value)).toEqual(cooldownUntil);
    expect(reasonOf(value)).toStartWith('Cooldown, then Джунглі');
    expect(
      claims({
        world: playerWorld({ expedition: expedition({ cooldownUntil }) }),
      }),
    ).toBe(false);
  });

  test('after counting what the last harvest brought', () => {
    const value = step({
      world: playerWorld({
        expedition: expedition({ collectedAt: shifted(MINUTE_MS) }),
      }),
    });

    expect(sent(value)).toBe(ResourcesCommands.Inventory);
    expect(reasonOf(value)).toBe('See what the expedition brought');
  });
});

describe('expeditioning collects', () => {
  test('waits while the expedition is out', () => {
    const endsAt = shifted(90 * MINUTE_MS);
    const value = step({
      world: playerWorld({
        expedition: expedition({
          status: ExpeditionStatus.Out,
          expedition: ExpeditionId.Jungle,
          endsAt,
        }),
      }),
      memory: memoryWith(
        { until: { kind: ExpeditioningGoal.Count, count: 5 } },
        { launched: 3, collected: 2 },
      ),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(untilOf(value)).toEqual(endsAt);
    expect(reasonOf(value)).toBe('Джунглі is out (2 of 5 collected)');
  });

  test('wherever the player is, without claiming them', () => {
    const sea = playerWorld({
      location: at(CurrentLocation.Sea),
      expedition: READY,
    });

    expect(sent(step({ world: sea }))).toBe(ExpeditionCommands.COLLECT);
    expect(claims({ world: sea })).toBe(false);
    expect(
      sent(
        step({
          world: playerWorld({
            expedition: expedition({
              status: ExpeditionStatus.Out,
              expedition: ExpeditionId.Jungle,
              endsAt: shifted(-MINUTE_MS),
            }),
          }),
        }),
      ),
    ).toBe(ExpeditionCommands.COLLECT);
  });

  test('reads the room first when it is old or a sale changed it', () => {
    const old = fact({ used: 100, total: 270 }, shifted(-3 * MINUTE_MS));

    expect(
      sent(
        step({
          world: playerWorld({ expedition: READY, inventorySpace: old }),
        }),
      ),
    ).toBe(ResourcesCommands.Inventory);
    expect(
      sent(
        step({
          world: playerWorld({ expedition: READY }),
          memory: memoryWith({}, { recount: true }),
        }),
      ),
    ).toBe(ResourcesCommands.Inventory);
    expect(
      sent(
        step({
          world: playerWorld({ expedition: READY, inventorySpace: null }),
        }),
      ),
    ).toBe(ResourcesCommands.Inventory);
  });

  test('sells the biggest stack it may to keep 10 free', () => {
    const items = [
      CRYSTAL(40),
      good('carrot', 'Морква', 30, GoodsCategory.Vegetable),
      good('worm', "Черв'як", 20, GoodsCategory.Mine),
      good('flint', 'Кремінь', 12, GoodsCategory.Mine),
      good('berries', 'Ягоди', 9, GoodsCategory.Meadow),
      good('titan_shard', 'Осколок Титана', 50, GoodsCategory.ExtraRare),
    ];
    const value = step({
      world: playerWorld({ expedition: READY }, items, {
        used: 265,
        total: 270,
      }),
      memory: memoryWith({}, { refusedSales: ["черв'як"] }),
    });

    expect(sent(value)).toBe(`${ResourcesCommands.Sell} кремінь 5`);
    expect(reasonOf(value)).toBe(
      'Sell 5 Кремінь: 5 free, 10 kept before collecting Джунглі',
    );
  });

  test('sells only its own extended prestige goods', () => {
    const items = [
      good(
        'coral_berry',
        'Коралова ягода',
        30,
        GoodsCategory.ExtendedPrestige,
        2,
      ),
      good('palm_oil', 'Пальмова олія', 8, GoodsCategory.ExtendedPrestige, 1),
    ];
    const value = step({
      world: playerWorld(
        { expedition: READY, profile: profile(10, 1) },
        items,
        { used: 268, total: 270 },
      ),
      memory: memoryWith({ until: { kind: ExpeditioningGoal.Stopped } }),
    });

    expect(sent(value)).toBe(`${ResourcesCommands.Sell} пальмова олія 8`);
  });

  test('waits for room when nothing may be sold; the loot waits too', () => {
    const value = step({
      world: playerWorld({ expedition: READY }, [CRYSTAL(5)], {
        used: 265,
        total: 270,
      }),
      memory: memoryWith({}, { voided: 1 }),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(untilOf(value)).toEqual(shifted(30 * MINUTE_MS));
    expect(reasonOf(value)).toBe(
      'Inventory 265/270 and nothing to sell; Джунглі waits (1 haul lost to a full inventory)',
    );
  });
});

describe('expeditioning stops', () => {
  test('once the next level has its goods', () => {
    expect(step({ world: playerWorld({}, [CRYSTAL(3)]) }).kind).toBe(
      StepKind.Done,
    );
  });

  test('after the count, not before', () => {
    const count = {
      until: { kind: ExpeditioningGoal.Count, count: 2 },
    } as const;

    expect(
      step({ memory: memoryWith(count, { launched: 2, collected: 2 }) }).kind,
    ).toBe(StepKind.Done);
    expect(
      sent(step({ memory: memoryWith(count, { launched: 2, collected: 1 }) })),
    ).toBe(`${LAUNCH} Джунглі`);
  });

  test('never when run until stopped', () => {
    expect(
      sent(
        step({
          world: playerWorld({}, [CRYSTAL(3)]),
          memory: memoryWith({ until: { kind: ExpeditioningGoal.Stopped } }),
        }),
      ),
    ).toBe(`${LAUNCH} Джунглі`);
  });
});

describe('expeditioning results', () => {
  const read = (state: Partial<ExpeditionState>): PlayerWorld =>
    playerWorld({ expedition: expedition(state, 'reply') });

  test('counts a launch the world read', () => {
    expect(
      after(
        memoryWith({}, { launchUnsure: true }),
        result(LAUNCH, CommandOutcome.Started, { messageId: 'reply' }),
        read({ status: ExpeditionStatus.Out }),
      ),
    ).toMatchObject({ launched: 1, launchUnsure: false, misses: 0 });
  });

  test('a launch with no clear answer asks the status before another', () => {
    const missed = after(
      memoryWith(),
      result(LAUNCH, null, { reason: ResultReason.Timeout, args: ['Джунглі'] }),
    );

    expect(missed).toMatchObject({
      launched: 0,
      launchUnsure: true,
      misses: 1,
      missed: 'expedition-launch Джунглі',
      retryAt: shifted(MINUTE_MS).toISOString(),
    });
    expect(
      after(
        missed as ExpeditioningMemory,
        result(LAUNCH, CommandOutcome.NotAtShore, {
          reason: ResultReason.Refused,
          messageId: 'other',
        }),
      ),
    ).toMatchObject({
      misses: 2,
      retryAt: shifted(2 * MINUTE_MS).toISOString(),
    });
  });

  test('a launch during a trip is a miss, not a failure', () => {
    expect(
      after(
        memoryWith(),
        result(LAUNCH, CommandOutcome.OnTrip, {
          reason: ResultReason.Refused,
          messageId: 'busy',
          args: ['Джунглі'],
        }),
      ),
    ).toMatchObject({ misses: 1, launchUnsure: true, launched: 0 });
  });

  test('a cooldown or one already out is news, not a miss', () => {
    expect(
      after(
        memoryWith(),
        result(LAUNCH, CommandOutcome.ExpeditionCooldown, {
          reason: ResultReason.Refused,
          messageId: 'cooldown',
        }),
        read({ cooldownUntil: shifted(10 * MINUTE_MS) }),
      ),
    ).toMatchObject({ misses: 0, launchUnsure: false });
    expect(
      after(
        memoryWith(),
        result(LAUNCH, CommandOutcome.AlreadyBusy, {
          reason: ResultReason.Refused,
          messageId: 'reply',
        }),
        read({ status: ExpeditionStatus.Out }),
      ),
    ).toMatchObject({ misses: 0, launched: 0 });
  });

  test('fails on an unknown expedition or too low a level', () => {
    const value = after(
      memoryWith(),
      result(LAUNCH, CommandOutcome.UnknownExpedition, {
        reason: ResultReason.Refused,
        args: ['Безодня'],
      }),
    );

    expect(isFailure(value)).toBe(true);
    expect(value).toEqual({
      failed: true,
      reason:
        'The game does not know the expedition: expedition-launch Безодня',
    });
  });

  test('counts a harvest only for an expedition this run sent', () => {
    const loot = result(ExpeditionCommands.COLLECT, CommandOutcome.Collected, {
      messageId: 'reply',
    });
    const collected = read({ collectedAt: NOW });

    expect(
      after(memoryWith({}, { launched: 1 }), loot, collected),
    ).toMatchObject({
      collected: 1,
      voided: 0,
    });
    expect(after(memoryWith(), loot, collected)).toMatchObject({
      collected: 0,
    });
    expect(
      after(memoryWith({}, { launched: 1 }), loot, read({ voided: true })),
    ).toMatchObject({ collected: 1, voided: 1 });
  });

  test('reads the inventory again after any sale, and drops a refused good', () => {
    const args = ['кремінь', '5'];

    expect(
      after(
        memoryWith(),
        result(ResourcesCommands.Sell, CommandOutcome.Sold, { args }),
      ),
    ).toMatchObject({ recount: true, refusedSales: [] });
    expect(
      after(
        memoryWith(),
        result(ResourcesCommands.Sell, CommandOutcome.UnknownGoods, {
          reason: ResultReason.Refused,
          args,
        }),
      ),
    ).toMatchObject({ recount: true, refusedSales: ['кремінь'], misses: 0 });
    expect(
      after(
        memoryWith({}, { recount: true }),
        result(ResourcesCommands.Inventory, CommandOutcome.Answered, {
          messageId: 'inventory',
        }),
      ),
    ).toMatchObject({ recount: false });
  });

  test('a reply the world did not read is a miss; a return is ignored', () => {
    const memory = memoryWith();

    expect(
      after(
        memory,
        result(ProfileCommands.PROFILE, CommandOutcome.Answered, {
          messageId: 'unread',
        }),
      ),
    ).toMatchObject({ misses: 1 });
    expect(
      after(memory, result(FishingCommands.RETURN, CommandOutcome.Arrived)),
    ).toBe(memory);
  });
});
