import { describe, expect, test } from 'bun:test';

import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import type { Commands } from '../../../shared/protocol/commands/commands.js';
import { ExpeditionCommands } from '../../../shared/protocol/commands/expedition.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import { ExpeditionId } from '../../../shared/protocol/expeditions.js';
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
  type LevelGoods,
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
  INITIAL_MEMORY,
  type ExpeditioningMemory,
} from '../expeditioning/memory.js';
import { at, NOW, world } from './world-fixture.js';

const MINUTE_MS = 60_000;
const LAUNCH = ExpeditionCommands.LAUNCH;
const shifted = (ms: number): Date => new Date(NOW.getTime() + ms);

const fact = <T>(value: T, observedAt = NOW, messageId = 'reply'): Fact<T> => ({
  value,
  observedAt,
  messageId,
});

const profile = (
  level: number,
  extendedPrestigeLevel = 0,
  xp: number | null = null,
): Fact<ProfileFact> =>
  fact({ level, prestigeLevel: 23, extendedPrestigeLevel, xp }, NOW, 'profile');

const good = (
  id: string,
  name: string,
  quantity: number,
  category: GoodsCategory | null,
  epLevel: number | null = null,
): InventoryItem => ({ id, name, quantity, category, epLevel });

const crystals = (quantity: number): InventoryItem =>
  good('jungle_crystal', 'Кристал Джунглів', quantity, GoodsCategory.Artifact);

const IDLE: ExpeditionState = {
  status: ExpeditionStatus.Idle,
  expedition: null,
  endsAt: null,
  cooldownUntil: null,
  collectedAt: null,
  voided: false,
  loot: {},
};

const expedition = (
  state: Partial<ExpeditionState> = {},
  messageId = 'status',
): Fact<ExpeditionState> => fact({ ...IDLE, ...state }, NOW, messageId);

const READY = expedition({
  status: ExpeditionStatus.Ready,
  expedition: ExpeditionId.Jungle,
});

// A `рівень` reply: what the level needs and what the player has.
const told = (
  level: number,
  need: Record<string, number>,
  have: Record<string, number> = {},
  options: { xp?: LevelGoods['xp']; at?: Date; unread?: string[] } = {},
): Fact<LevelGoods> =>
  fact(
    { level, need, have, xp: options.xp ?? null, unread: options.unread ?? [] },
    options.at ?? NOW,
    'level-goods',
  );

// The reply about level 11 while the catalog did not know the crystal.
const UNREAD_CRYSTAL = '💎Кристал Джунглів: 0/3❌';

const LEVEL_11 = told(11, { jungle_crystal: 3 }, { jungle_crystal: 0 });

// A level 10 player ashore, idle, told what level 11 needs. The inventory of
// 100 of 270 was read a minute before that reply.
const playerWorld = (
  overrides: Partial<PlayerWorld> = {},
  items: InventoryItem[] = [],
  space = { used: 100, total: 270 },
  inventoryAt = shifted(-MINUTE_MS),
): PlayerWorld =>
  world({
    location: at(CurrentLocation.Shore),
    profile: profile(10),
    expedition: expedition(),
    inventory: fact(items, inventoryAt, 'inventory'),
    inventorySpace: fact(space, inventoryAt, 'inventory'),
    levelGoods: LEVEL_11,
    ...overrides,
  });

const memoryWith = (
  rest: Partial<ExpeditioningMemory> = {},
): ExpeditioningMemory => ({ ...INITIAL_MEMORY, ...rest });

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

describe('expeditioning asks first', () => {
  test('reads the level when unknown, and leaves a stale one to Intelligence', () => {
    expect(sent(step({ world: playerWorld({ profile: null }) }))).toBe(
      ProfileCommands.PROFILE,
    );
    expect(
      sent(
        step({
          world: playerWorld({ stale: { buffs: false, profile: true } }),
        }),
      ),
    ).toBe(`${LAUNCH} Джунглі`);
  });

  test('rests below level 10, without failing', () => {
    expect(step({ world: playerWorld({ profile: profile(9) }) })).toEqual({
      kind: StepKind.Wait,
      reason: 'Expeditions open at level 10; the player is level 9',
      until: undefined,
    });
  });

  test('asks the status when unknown, or after an unclear launch', () => {
    expect(sent(step({ world: playerWorld({ expedition: null }) }))).toBe(
      ExpeditionCommands.STATUS,
    );
    expect(sent(step({ memory: memoryWith({ launchUnsure: true }) }))).toBe(
      ExpeditionCommands.STATUS,
    );
  });

  test('asks `рівень` what the next level needs', () => {
    const ask = (levelGoods: PlayerWorld['levelGoods']): Step =>
      step({ world: playerWorld({ levelGoods }) });

    expect(sent(ask(null))).toBe(ProfileCommands.LEVEL);
    expect(reasonOf(ask(null))).toBe('Ask what level 11 needs');
    // An hour on, or once the level is reached, the reply is asked again.
    expect(
      sent(
        ask(
          told(11, { jungle_crystal: 3 }, {}, { at: shifted(-61 * MINUTE_MS) }),
        ),
      ),
    ).toBe(ProfileCommands.LEVEL);
    expect(
      reasonOf(
        step({
          world: playerWorld({ profile: profile(11), levelGoods: LEVEL_11 }),
        }),
      ),
    ).toBe('Ask what level 12 needs');
  });

  test('asks again in 15 minutes when the catalog did not know a good', () => {
    const unread = (minutes: number): Step =>
      step({
        world: playerWorld({
          levelGoods: told(
            11,
            {},
            {},
            { at: shifted(-minutes * MINUTE_MS), unread: [UNREAD_CRYSTAL] },
          ),
        }),
      });

    expect(sent(unread(14))).toBeNull();
    expect(sent(unread(16))).toBe(ProfileCommands.LEVEL);
  });

  test('waits after a miss', () => {
    const retryAt = shifted(2 * MINUTE_MS);
    const value = step({
      memory: memoryWith({
        misses: 2,
        missed: 'level',
        retryAt: retryAt.toISOString(),
      }),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(untilOf(value)).toEqual(retryAt);
    expect(reasonOf(value)).toBe('No usable answer to level; asking again');
  });
});

describe('expeditioning gathers what the next level lacks', () => {
  test('launches the expedition that brings it', () => {
    const value = step();

    expect(sent(value)).toBe(`${LAUNCH} Джунглі`);
    expect(reasonOf(value)).toBe(
      'Launch Джунглі; level 11: 💎Кристал Джунглів 0/3',
    );
    expect(
      sent(
        step({
          world: playerWorld({
            profile: profile(12),
            levelGoods: told(13, { ruins_artifact: 2, ancient_coin: 8 }),
          }),
        }),
      ),
    ).toBe(`${LAUNCH} Руїни`);
  });

  test('takes the first open one in the order they open', () => {
    const level15 = told(
      15,
      {
        volcanic_core: 1,
        ruins_artifact: 1,
        cave_diamond: 1,
        jungle_crystal: 1,
      },
      { volcanic_core: 2, jungle_crystal: 2 },
    );

    expect(
      sent(
        step({
          world: playerWorld({ profile: profile(14), levelGoods: level15 }),
        }),
      ),
    ).toBe(`${LAUNCH} Печери`);
  });

  test('counts by the newer of the reply and the inventory', () => {
    const newer = (items: InventoryItem[]): PlayerWorld =>
      playerWorld(
        { levelGoods: told(11, { jungle_crystal: 3 }, { jungle_crystal: 2 }) },
        items,
        { used: 100, total: 270 },
        shifted(MINUTE_MS),
      );

    // The reply's 2 hold while the inventory is older.
    expect(reasonOf(step({ world: playerWorld({}, [crystals(3)]) }))).toBe(
      'Launch Джунглі; level 11: 💎Кристал Джунглів 0/3',
    );
    expect(sent(step({ world: newer([crystals(3)]) }))).toBe(
      ProfileCommands.LEVEL,
    );
    // An icon-only inventory can miss the crystals; the reply's count stays.
    expect(reasonOf(step({ world: newer([]) }))).toBe(
      'Launch Джунглі; level 11: 💎Кристал Джунглів 2/3',
    );
  });

  test('never takes goods the catalog did not know for in', () => {
    const value = step({
      world: playerWorld(
        { levelGoods: told(11, {}, {}, { unread: [UNREAD_CRYSTAL] }) },
        [],
        { used: 100, total: 270 },
        shifted(MINUTE_MS),
      ),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(untilOf(value)).toEqual(shifted(15 * MINUTE_MS));
    expect(reasonOf(value)).toBe(
      'Level 11 needs goods the catalog does not know; level 11: not in the catalog: 💎Кристал Джунглів: 0/3❌',
    );
  });

  test('still gathers the goods it knows beside ones it did not', () => {
    const value = step({
      world: playerWorld({
        profile: profile(13),
        levelGoods: told(
          14,
          { ruins_artifact: 2 },
          { ruins_artifact: 1 },
          { unread: ['🔮Невідомий камінь: 0/2❌'] },
        ),
      }),
    });

    expect(sent(value)).toBe(`${LAUNCH} Руїни`);
    expect(reasonOf(value)).toBe(
      'Launch Руїни; level 14: 🏺Артефакт руїн 1/2, not in the catalog: 🔮Невідомий камінь: 0/2❌',
    );
  });

  test('reads the inventory after a harvest', () => {
    const value = step({
      world: playerWorld({
        expedition: expedition({ collectedAt: NOW }),
      }),
    });

    expect(sent(value)).toBe(ResourcesCommands.Inventory);
    expect(reasonOf(value)).toBe('See what the expedition brought');
  });
});

describe('expeditioning sells what a harvest brought and the level does not need', () => {
  const COLLECTED = shifted(-2 * MINUTE_MS);
  const HAUL_AT = COLLECTED.toISOString();
  const SELL = ResourcesCommands.Sell;
  // Level 11 needs 3 crystals; the jungle brought 2 of them and spares.
  const hauled = (
    loot: Record<string, number> = {
      jungle_crystal: 2,
      parrot_feather: 1,
      liana_rope: 3,
    },
    levelGoods = told(11, { jungle_crystal: 3 }, { jungle_crystal: 2 }),
  ): PlayerWorld =>
    playerWorld({
      expedition: expedition({ collectedAt: COLLECTED, loot }),
      levelGoods,
    });

  test('sells each spare good, as many as the harvest brought', () => {
    const first = step({ world: hauled() });

    expect(sent(first)).toBe(`${SELL} перо папуги 1`);
    expect(reasonOf(first)).toBe(
      'Sell 1 перо папуги from the haul: level 11 does not need it; level 11: 💎Кристал Джунглів 2/3',
    );
    expect(
      sent(
        step({
          world: hauled(),
          memory: memoryWith({
            haul: { at: HAUL_AT, offered: ['перо папуги'] },
          }),
        }),
      ),
    ).toBe(`${SELL} ліанова мотузка 3`);
  });

  test('keeps what the level needs and goes on once the spares are offered', () => {
    expect(
      sent(
        step({
          world: hauled(),
          memory: memoryWith({
            haul: { at: HAUL_AT, offered: ['перо папуги', 'ліанова мотузка'] },
          }),
        }),
      ),
    ).toBe(`${LAUNCH} Джунглі`);
    expect(sent(step({ world: hauled({ jungle_crystal: 2 }) }))).toBe(
      `${LAUNCH} Джунглі`,
    );
  });

  test('what was offered from an earlier harvest does not count', () => {
    expect(
      sent(
        step({
          world: hauled(),
          memory: memoryWith({
            haul: { at: NOW.toISOString(), offered: ['перо папуги'] },
          }),
        }),
      ),
    ).toBe(`${SELL} перо папуги 1`);
  });

  test('never offers a good the market refused', () => {
    expect(
      sent(
        step({
          world: hauled({ parrot_feather: 1 }),
          memory: memoryWith({ refusedSales: ['перо папуги'] }),
        }),
      ),
    ).toBe(`${LAUNCH} Джунглі`);
  });

  test('sells nothing while the level names goods the catalog does not know', () => {
    const value = step({
      world: hauled(
        { parrot_feather: 1 },
        told(
          11,
          { jungle_crystal: 3 },
          { jungle_crystal: 3 },
          { unread: [UNREAD_CRYSTAL] },
        ),
      ),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(reasonOf(value)).toContain('the catalog does not know');
  });

  test('asks what the level needs and reads the inventory first', () => {
    expect(
      sent(
        step({
          world: playerWorld({
            expedition: expedition({
              collectedAt: COLLECTED,
              loot: { parrot_feather: 1 },
            }),
            levelGoods: null,
          }),
        }),
      ),
    ).toBe(ProfileCommands.LEVEL);
    expect(
      sent(
        step({
          world: playerWorld({
            expedition: expedition({
              collectedAt: NOW,
              loot: { parrot_feather: 1 },
            }),
          }),
        }),
      ),
    ).toBe(ResourcesCommands.Inventory);
  });

  test('a harvest good is offered once, whatever the market says', () => {
    const seen = hauled();
    const args = ['перо папуги', '1'];

    expect(
      after(memoryWith(), result(SELL, CommandOutcome.Sold, { args }), seen),
    ).toMatchObject({
      recount: true,
      haul: { at: HAUL_AT, offered: ['перо папуги'] },
      refusedSales: [],
    });
    expect(
      after(
        memoryWith({ haul: { at: HAUL_AT, offered: ['ліанова мотузка'] } }),
        result(SELL, CommandOutcome.NotEnough, {
          reason: ResultReason.Refused,
          args,
        }),
        seen,
      ),
    ).toMatchObject({
      misses: 0,
      haul: { at: HAUL_AT, offered: ['ліанова мотузка', 'перо папуги'] },
      refusedSales: [],
    });
    expect(
      after(
        memoryWith(),
        result(SELL, null, { reason: ResultReason.Timeout, args }),
        seen,
      ),
    ).toMatchObject({ misses: 1, haul: null });
  });
});

describe('expeditioning levels up', () => {
  const inHand = told(
    11,
    { jungle_crystal: 3 },
    { jungle_crystal: 3 },
    {
      xp: { have: 50_209, need: 58_000 },
    },
  );

  test('with `рівень` once the goods are in', () => {
    const value = step({
      world: playerWorld(
        {},
        [crystals(3)],
        { used: 100, total: 270 },
        shifted(MINUTE_MS),
      ),
    });

    expect(sent(value)).toBe(ProfileCommands.LEVEL);
    expect(reasonOf(value)).toBe('Level up to 11');
  });

  test('waits for the XP the reply said was short, at most an hour', () => {
    const value = step({
      world: playerWorld({
        profile: profile(10, 0, 52_000),
        levelGoods: inHand,
      }),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(untilOf(value)).toEqual(shifted(60 * MINUTE_MS));
    expect(reasonOf(value)).toBe(
      'Level 11 waits for XP: 52000/58000; level 11: 💎Кристал Джунглів 3/3',
    );
  });

  test('as soon as the world sees the XP', () => {
    const value = step({
      world: playerWorld({
        profile: profile(10, 0, 58_100),
        levelGoods: inHand,
      }),
    });

    expect(sent(value)).toBe(ProfileCommands.LEVEL);
    expect(reasonOf(value)).toBe('Level up to 11: the XP is there');
  });

  test('rests at level 15, ready once 128,000 XP is in', () => {
    expect(
      reasonOf(
        step({ world: playerWorld({ profile: profile(15, 0, 120_000) }) }),
      ),
    ).toBe(
      'Level 15: the extended prestige needs 128000 XP, the player has 120000',
    );
    expect(
      reasonOf(
        step({ world: playerWorld({ profile: profile(15, 0, 128_000) }) }),
      ),
    ).toBe('Level 15 and 128000 XP: ready for the extended prestige');
  });
});

describe('expeditioning launches', () => {
  test('ashore, claiming the player', () => {
    expect(sent(step())).toBe(`${LAUNCH} Джунглі`);
    expect(claims()).toBe(true);
  });

  test('from the sea, bringing the player back first', () => {
    const sea = playerWorld({ location: at(CurrentLocation.Sea) });
    const value = step({ world: sea });

    expect(sent(value)).toBe(FishingCommands.RETURN);
    expect(reasonOf(value)).toBe(
      'Launch Джунглі; level 11: 💎Кристал Джунглів 0/3: back ashore first',
    );
    expect(claims({ world: sea })).toBe(true);
  });

  test('never cuts a trip short or leaves a fight: it waits for them', () => {
    const base = playerWorld({ location: at(CurrentLocation.Sea) });
    const boss = {
      value: {
        name: 'Гігантський Восьминіг',
        hp: 3000,
        fleesAt: shifted(15 * MINUTE_MS),
        endedAt: null,
      },
      observedAt: NOW,
      messageId: 'boss',
    };
    const fighting = playerWorld({
      location: at(CurrentLocation.Sea),
      shared: { ...base.shared, seaBoss: boss },
    });

    for (const away of [
      playerWorld({ location: at(CurrentLocation.Mine) }),
      playerWorld({ location: at(CurrentLocation.Meadow) }),
      fighting,
    ]) {
      const value = step({ world: away });

      expect(value.kind).toBe(StepKind.Wait);
      expect(reasonOf(value)).toContain('waiting for the shore');
      expect(claims({ world: away })).toBe(false);
    }
  });

  test('nothing but the launch brings the player back', () => {
    const sea = playerWorld({
      location: at(CurrentLocation.Sea),
      levelGoods: null,
    });

    expect(sent(step({ world: sea }))).toBe(ProfileCommands.LEVEL);
    expect(claims({ world: sea })).toBe(false);
  });

  test('once the cooldown is over', () => {
    const cooldownUntil = shifted(20 * MINUTE_MS);
    const cooling = playerWorld({ expedition: expedition({ cooldownUntil }) });
    const value = step({ world: cooling });

    expect(value.kind).toBe(StepKind.Wait);
    expect(untilOf(value)).toEqual(cooldownUntil);
    expect(reasonOf(value)).toStartWith('Cooldown, then Джунглі');
    expect(claims({ world: cooling })).toBe(false);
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
      memory: memoryWith({ voided: 1 }),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(untilOf(value)).toEqual(endsAt);
    expect(reasonOf(value)).toBe(
      'Джунглі is out; level 11: 💎Кристал Джунглів 0/3 (1 haul lost to a full inventory)',
    );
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
          memory: memoryWith({ recount: true }),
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
      crystals(40),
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
      memory: memoryWith({ refusedSales: ["черв'як"] }),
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
    });

    expect(sent(value)).toBe(`${ResourcesCommands.Sell} пальмова олія 8`);
  });

  test('waits for room when nothing may be sold; the loot waits too', () => {
    const value = step({
      world: playerWorld({ expedition: READY }, [crystals(5)], {
        used: 265,
        total: 270,
      }),
    });

    expect(value.kind).toBe(StepKind.Wait);
    expect(untilOf(value)).toEqual(shifted(29 * MINUTE_MS));
    expect(reasonOf(value)).toBe(
      'Inventory 265/270 and nothing to sell; Джунглі waits; level 11: 💎Кристал Джунглів 0/3',
    );
  });
});

describe('expeditioning results', () => {
  const read = (state: Partial<ExpeditionState>): PlayerWorld =>
    playerWorld({ expedition: expedition(state, 'reply') });

  test('a launch the world read settles it', () => {
    expect(
      after(
        memoryWith({ launchUnsure: true, misses: 1 }),
        result(LAUNCH, CommandOutcome.Started, { messageId: 'reply' }),
        read({ status: ExpeditionStatus.Out }),
      ),
    ).toMatchObject({ launchUnsure: false, misses: 0 });
  });

  test('a launch with no clear answer asks the status before another', () => {
    const first = after(
      memoryWith(),
      result(LAUNCH, null, { reason: ResultReason.Timeout, args: ['Джунглі'] }),
    );

    expect(first).toMatchObject({
      launchUnsure: true,
      misses: 1,
      missed: 'expedition-launch Джунглі',
      retryAt: shifted(MINUTE_MS).toISOString(),
    });
    expect(
      after(
        first as ExpeditioningMemory,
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
    ).toMatchObject({ misses: 1, launchUnsure: true });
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
    ).toMatchObject({ misses: 0 });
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

  test('counts a harvest lost to a full inventory', () => {
    const loot = result(ExpeditionCommands.COLLECT, CommandOutcome.Collected, {
      messageId: 'reply',
    });

    expect(after(memoryWith(), loot, read({ collectedAt: NOW }))).toMatchObject(
      { voided: 0 },
    );
    expect(after(memoryWith(), loot, read({ voided: true }))).toMatchObject({
      voided: 1,
    });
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
        memoryWith({ recount: true }),
        result(ResourcesCommands.Inventory, CommandOutcome.Answered, {
          messageId: 'inventory',
        }),
      ),
    ).toMatchObject({ recount: false });
  });

  test('a level bought counts and calls for a fresh read of the room', () => {
    expect(
      after(
        memoryWith({ misses: 1 }),
        result(ProfileCommands.LEVEL, CommandOutcome.LevelledUp),
      ),
    ).toMatchObject({ misses: 0, recount: true });
  });

  test('a `рівень` reply counts only about a level still ahead', () => {
    const asked = result(ProfileCommands.LEVEL, CommandOutcome.Answered, {
      messageId: 'level-goods',
    });

    expect(after(memoryWith(), asked)).toMatchObject({ misses: 0 });
    expect(
      after(memoryWith(), asked, playerWorld({ profile: profile(11) })),
    ).toMatchObject({ misses: 1 });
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
