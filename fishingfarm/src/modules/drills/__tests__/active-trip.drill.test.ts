import { describe, expect, test } from 'bun:test';

import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import type { Commands } from '../../../shared/protocol/commands/commands.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import {
  ResultReason,
  type CommandResult,
} from '../../command-slot/command-result.js';
import {
  CurrentLocation,
  GoodsCategory,
  Occupation,
  type Fact,
  type InventoryItem,
  type PlayerWorld,
  type ProfileFact,
} from '../../world/world.types.js';
import { activeGatheringDrill } from '../active-gathering.drill.js';
import { activeMiningDrill } from '../active-mining.drill.js';
import { SaleGroup, type Sale } from '../active-trip/sale-rounds.js';
import { Stage, type ActiveTripMemory } from '../active-trip/stages.js';
import { isFailure, StepKind } from '../drill.js';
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

const MINUTE_MS = 60_000;

const minutesAgo = (minutes: number): Date =>
  new Date(NOW.getTime() - minutes * MINUTE_MS);

const afterStart = (start: Date, minutes: number): string =>
  new Date(start.getTime() + minutes * MINUTE_MS).toISOString();

const CATEGORIES: Record<string, GoodsCategory> = {
  flint: GoodsCategory.Mine,
  worm: GoodsCategory.Mine,
  carrot_seed: GoodsCategory.Seed,
  tomato_seed: GoodsCategory.Seed,
  sea_salt: GoodsCategory.Other,
  mushroom: GoodsCategory.Meadow,
  lavender: GoodsCategory.Meadow,
  coral_berry: GoodsCategory.ExtendedPrestige,
  palm_oil: GoodsCategory.ExtendedPrestige,
};

// Goods as the catalog files them; the extended prestige ones are level 1.
const item = (id: string, name: string, quantity: number): InventoryItem => {
  const category = CATEGORIES[id] ?? null;

  return {
    id,
    name,
    quantity,
    category,
    epLevel: category === GoodsCategory.ExtendedPrestige ? 1 : null,
  };
};

const profile = (extendedPrestigeLevel: number): Fact<ProfileFact> => ({
  value: { level: 10, prestigeLevel: 23, extendedPrestigeLevel, xp: 60677 },
  observedAt: NOW,
  messageId: 'profile',
});

const inventory = (...items: InventoryItem[]): Fact<InventoryItem[]> => ({
  value: items,
  observedAt: NOW,
  messageId: 'inventory',
});

// The player is at extended prestige level 1 unless a test says otherwise.
const shore = (overrides: Partial<PlayerWorld> = {}): PlayerWorld =>
  world({
    location: at(CurrentLocation.Shore),
    profile: profile(1),
    ...overrides,
  });

const mine = (overrides: Partial<PlayerWorld> = {}): PlayerWorld =>
  world({
    location: at(CurrentLocation.Mine),
    profile: profile(1),
    occupation: {
      kind: Occupation.Mining,
      endsAt: later(60 * 60),
      overdue: false,
    },
    ...overrides,
  });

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

const counted = ok(ResourcesCommands.Inventory, CommandOutcome.Answered);
const caught = ok(FishingCommands.FISHING, CommandOutcome.Caught);
const sold = ok(ResourcesCommands.Sell, CommandOutcome.Sold);

const onResult = (
  memory: ActiveTripMemory,
  result: CommandResult,
  input: PlayerWorld,
): ActiveTripMemory => {
  const next = activeMiningDrill.onResult!(memory, result, input);

  if (isFailure(next)) {
    throw new Error(next.reason);
  }

  return next;
};

// In the mine since `start`, with flint, coral berries and a carrot seed noted.
const trip = (
  start: Date,
  overrides: Partial<ActiveTripMemory> = {},
): ActiveTripMemory => ({
  ...activeMiningDrill.initialMemory,
  stage: Stage.Trip,
  tripStartedAt: start.toISOString(),
  baseline: { flint: 5, coral_berry: 2, carrot_seed: 1, sea_salt: 18 },
  dueAt: {
    [SaleGroup.Extended]: afterStart(start, 11),
    [SaleGroup.Regular]: afterStart(start, 16),
    [SaleGroup.Seeds]: afterStart(start, 31),
  },
  ...overrides,
});

const selling = (
  memory: ActiveTripMemory,
  round: SaleGroup,
  sales: Sale[],
): ActiveTripMemory => ({ ...memory, stage: Stage.Sell, round, sales });

const grown = inventory(
  item('flint', 'Кремінь', 9),
  item('coral_berry', 'Коралова ягода', 5),
  item('palm_oil', 'Пальмова олія', 2),
  item('carrot_seed', 'Насіння моркви', 1),
  item('tomato_seed', 'Насіння помідора', 3),
  item('sea_salt', 'Морська сіль', 30),
);

describe('Active mining', () => {
  describe('before the trip', () => {
    test('returns ashore from the sea first', () => {
      expect(commandOf(ask(activeMiningDrill, { world: world() }))).toBe(
        FishingCommands.RETURN,
      );
    });

    test('stops with an alarm when at sea later on', () => {
      const memory = {
        ...activeMiningDrill.initialMemory,
        stage: Stage.Depart,
      };

      expect(ask(activeMiningDrill, { world: world(), memory }).kind).toBe(
        StepKind.Fail,
      );
    });

    test('lets a trip already under way finish', () => {
      expect(ask(activeMiningDrill, { world: mine() })).toEqual({
        kind: StepKind.Wait,
        reason: 'Finishing mining',
        until: later(60 * 60),
      });
    });

    test('waits out the shovel rest', () => {
      const input = shore({ cooldowns: cooldowns({ dig: later(90) }) });

      expect(ask(activeMiningDrill, { world: input })).toEqual({
        kind: StepKind.Wait,
        reason: 'Shovel cooldown',
        until: later(90),
      });
    });

    test('digs for two hours once the shovel is ready', () => {
      const step = ask(activeMiningDrill, { world: shore() });

      expect(step.kind === StepKind.Command && step.request).toEqual({
        command: ResourcesCommands.Dig,
        args: ['120'],
      });
    });

    test('notes the inventory once the dig starts', () => {
      const started = {
        ...ok(ResourcesCommands.Dig, CommandOutcome.Started),
        observedAt: NOW.toISOString(),
      };
      const snapshot = onResult(
        activeMiningDrill.initialMemory,
        started,
        mine(),
      );

      expect(snapshot.stage).toBe(Stage.Snapshot);
      expect(
        commandOf(ask(activeMiningDrill, { world: mine(), memory: snapshot })),
      ).toBe(ResourcesCommands.Inventory);

      const noted = onResult(
        snapshot,
        counted,
        mine({ inventory: inventory(item('flint', 'Кремінь', 5)) }),
      );

      expect(noted).toMatchObject({
        stage: Stage.Trip,
        tripStartedAt: NOW.toISOString(),
        baseline: { flint: 5 },
        dueAt: {
          [SaleGroup.Extended]: afterStart(NOW, 11),
          [SaleGroup.Regular]: afterStart(NOW, 16),
          [SaleGroup.Seeds]: afterStart(NOW, 31),
        },
      });
    });

    test('asks the profile once when the level is unknown', () => {
      const snapshot = {
        ...activeMiningDrill.initialMemory,
        stage: Stage.Snapshot,
        tripStartedAt: NOW.toISOString(),
      };
      const unknown = mine({ profile: null });

      expect(
        commandOf(ask(activeMiningDrill, { world: unknown, memory: snapshot })),
      ).toBe(ProfileCommands.PROFILE);

      const asked = onResult(
        snapshot,
        ok(ProfileCommands.PROFILE, CommandOutcome.Answered),
        unknown,
      );

      expect(asked.profileAsked).toBe(true);
      expect(
        commandOf(ask(activeMiningDrill, { world: unknown, memory: asked })),
      ).toBe(ResourcesCommands.Inventory);
    });

    test('digs again when an unanswered dig never sent the player down', () => {
      const unanswered = refusedWith(
        ResourcesCommands.Dig,
        null,
        ResultReason.Timeout,
      );
      const snapshot = onResult(
        activeMiningDrill.initialMemory,
        unanswered,
        shore(),
      );

      expect(snapshot.stage).toBe(Stage.Snapshot);
      expect(
        onResult(snapshot, counted, shore({ inventory: inventory() })),
      ).toMatchObject({ stage: Stage.Depart, tripStartedAt: null });
    });

    test('keeps waiting when the shovel is not ready', () => {
      const memory = activeMiningDrill.initialMemory;
      const refusal = refusedWith(
        ResourcesCommands.Dig,
        CommandOutcome.ToolNotReady,
      );

      expect(onResult(memory, refusal, shore())).toEqual(memory);
    });
  });

  describe('in the mine', () => {
    test('waits for the first round that is due', () => {
      const memory = trip(minutesAgo(5));

      expect(ask(activeMiningDrill, { world: mine(), memory })).toEqual({
        kind: StepKind.Wait,
        reason: 'Away until the next round',
        until: new Date(afterStart(minutesAgo(5), 11)),
      });
    });

    test('sells only the extended goods that grew', () => {
      const memory = trip(minutesAgo(11));

      expect(commandOf(ask(activeMiningDrill, { world: mine(), memory }))).toBe(
        ResourcesCommands.Inventory,
      );

      const next = onResult(memory, counted, mine({ inventory: grown }));

      expect(next).toMatchObject({
        stage: Stage.Sell,
        round: SaleGroup.Extended,
        closing: null,
        sales: [
          { id: 'coral_berry', name: 'Коралова ягода', quantity: 3 },
          { id: 'palm_oil', name: 'Пальмова олія', quantity: 2 },
        ],
      });

      const step = ask(activeMiningDrill, { world: mine(), memory: next });

      expect(step.kind === StepKind.Command && step.request).toEqual({
        command: ResourcesCommands.Sell,
        args: ['коралова ягода', '3'],
      });
    });

    test('sells no extended goods below extended prestige', () => {
      const memory = trip(minutesAgo(11));
      const next = onResult(
        memory,
        counted,
        mine({ inventory: grown, profile: profile(0) }),
      );

      expect(next).toMatchObject({ stage: Stage.Trip, sales: [] });
    });

    test('sells no extended goods of another level', () => {
      const memory = trip(minutesAgo(11));
      const next = onResult(
        memory,
        counted,
        mine({ inventory: grown, profile: profile(2) }),
      );

      expect(next.sales).toEqual([]);
    });

    test('runs the group that has been due the longest first', () => {
      const start = minutesAgo(32);
      const memory = trip(start, {
        dueAt: {
          [SaleGroup.Extended]: afterStart(start, 33),
          [SaleGroup.Regular]: afterStart(start, 16),
          [SaleGroup.Seeds]: afterStart(start, 31),
        },
      });
      const next = onResult(memory, counted, mine({ inventory: grown }));

      expect(next.round).toBe(SaleGroup.Regular);
      expect(next.sales).toEqual([
        { id: 'flint', name: 'Кремінь', quantity: 4 },
      ]);
    });

    test('sells every seed kind beyond the note', () => {
      const start = minutesAgo(31);
      const memory = trip(start, {
        dueAt: {
          [SaleGroup.Extended]: afterStart(start, 33),
          [SaleGroup.Regular]: afterStart(start, 32),
          [SaleGroup.Seeds]: afterStart(start, 31),
        },
      });
      const next = onResult(memory, counted, mine({ inventory: grown }));

      expect(next.round).toBe(SaleGroup.Seeds);
      expect(next.sales).toEqual([
        { id: 'tomato_seed', name: 'Насіння помідора', quantity: 3 },
      ]);
    });

    test('moves the round on to its next time after the last sale', () => {
      const start = minutesAgo(12);
      const memory = selling(trip(start), SaleGroup.Extended, [
        { id: 'palm_oil', name: 'Пальмова олія', quantity: 2 },
      ]);
      const next = onResult(memory, sold, mine());

      expect(next).toMatchObject({
        stage: Stage.Trip,
        round: null,
        sales: [],
        dueAt: { [SaleGroup.Extended]: afterStart(start, 22) },
      });
    });

    test('skips round times a late round missed', () => {
      const start = minutesAgo(40);
      const memory = trip(start);
      const next = onResult(
        memory,
        counted,
        mine({ inventory: inventory(item('flint', 'Кремінь', 5)) }),
      );

      // Nothing extended grew, so the round ends at once.
      expect(next).toMatchObject({
        stage: Stage.Trip,
        dueAt: { [SaleGroup.Extended]: afterStart(start, 44) },
      });
    });

    test('follows goods used up by hand down, and sells what grows later', () => {
      const start = minutesAgo(16);
      const memory = trip(start, {
        baseline: { worm: 5 },
        dueAt: {
          [SaleGroup.Extended]: afterStart(start, 22),
          [SaleGroup.Regular]: afterStart(start, 16),
          [SaleGroup.Seeds]: afterStart(start, 31),
        },
      });
      const used = onResult(
        memory,
        counted,
        mine({ inventory: inventory(item('worm', "Черв'як", 2)) }),
      );

      expect(used.baseline).toEqual({ worm: 2 });

      const later32 = {
        ...used,
        dueAt: { ...used.dueAt!, [SaleGroup.Regular]: NOW.toISOString() },
      };
      const regrown = onResult(
        later32,
        counted,
        mine({ inventory: inventory(item('worm', "Черв'як", 4)) }),
      );

      expect(regrown.sales).toEqual([
        { id: 'worm', name: "Черв'як", quantity: 2 },
      ]);
    });

    test('keeps an item the market does not know', () => {
      const memory = selling(trip(minutesAgo(12)), SaleGroup.Extended, [
        { id: 'palm_oil', name: 'Пальмова олія', quantity: 2 },
      ]);
      const refused = onResult(
        memory,
        refusedWith(ResourcesCommands.Sell, CommandOutcome.UnknownGoods),
        mine(),
      );

      expect(refused.unsellable).toEqual(['palm_oil']);

      const due = {
        ...refused,
        dueAt: { ...refused.dueAt!, [SaleGroup.Extended]: NOW.toISOString() },
      };

      expect(onResult(due, counted, mine({ inventory: grown })).sales).toEqual([
        { id: 'coral_berry', name: 'Коралова ягода', quantity: 3 },
      ]);
    });

    test('sells again what the game never answered', () => {
      const start = minutesAgo(17);
      const memory = selling(trip(start), SaleGroup.Regular, [
        { id: 'flint', name: 'Кремінь', quantity: 4 },
      ]);
      const unanswered = onResult(
        memory,
        refusedWith(ResourcesCommands.Sell, null, ResultReason.Timeout),
        mine(),
      );

      expect(unanswered).toMatchObject({
        stage: Stage.Trip,
        baseline: memory.baseline,
      });

      const due = {
        ...unanswered,
        dueAt: {
          [SaleGroup.Extended]: afterStart(start, 22),
          [SaleGroup.Regular]: NOW.toISOString(),
          [SaleGroup.Seeds]: afterStart(start, 31),
        },
      };

      expect(onResult(due, counted, mine({ inventory: grown })).sales).toEqual([
        { id: 'flint', name: 'Кремінь', quantity: 4 },
      ]);
    });
  });

  describe('after the trip', () => {
    test('casts once before the closing rounds', () => {
      const memory = trip(minutesAgo(121));
      const back = shore({ inventory: grown });

      expect(commandOf(ask(activeMiningDrill, { world: back, memory }))).toBe(
        FishingCommands.FISHING,
      );

      const cast = onResult(memory, caught, back);

      expect(cast.castAfterReturn).toBe(true);
      expect(
        commandOf(ask(activeMiningDrill, { world: back, memory: cast })),
      ).toBe(ResourcesCommands.Inventory);
    });

    test('waits for the rod before the cast', () => {
      const back = shore({ cooldowns: cooldowns({ fishing: later(30) }) });

      expect(
        ask(activeMiningDrill, { world: back, memory: trip(minutesAgo(121)) }),
      ).toEqual({
        kind: StepKind.Wait,
        reason: 'Rod cooldown',
        until: later(30),
      });
    });

    test('casts again when the rod was not ready', () => {
      const memory = trip(minutesAgo(121));
      const notReady = refusedWith(
        FishingCommands.FISHING,
        CommandOutcome.RodNotReady,
      );

      expect(onResult(memory, notReady, shore()).castAfterReturn).toBe(false);
    });

    test('counts a cast the game refused for good', () => {
      const memory = trip(minutesAgo(121));
      const muted = refusedWith(FishingCommands.FISHING, CommandOutcome.Muted);

      expect(onResult(memory, muted, shore()).castAfterReturn).toBe(true);
    });

    test('closes with regular, seeds, then extended goods', () => {
      const memory = trip(minutesAgo(121), { castAfterReturn: true });
      const back = shore({ inventory: grown });

      expect(commandOf(ask(activeMiningDrill, { world: back, memory }))).toBe(
        ResourcesCommands.Inventory,
      );

      const regular = onResult(memory, counted, back);

      expect(regular).toMatchObject({
        round: SaleGroup.Regular,
        closing: [SaleGroup.Regular, SaleGroup.Seeds, SaleGroup.Extended],
        sales: [{ id: 'flint', quantity: 4 }],
      });

      const seedsNext = onResult(regular, sold, back);

      expect(seedsNext).toMatchObject({
        stage: Stage.Trip,
        closing: [SaleGroup.Seeds, SaleGroup.Extended],
      });

      const seeds = onResult(seedsNext, counted, back);

      expect(seeds).toMatchObject({
        round: SaleGroup.Seeds,
        sales: [{ id: 'tomato_seed', quantity: 3 }],
      });

      const extended = onResult(onResult(seeds, sold, back), counted, back);

      expect(extended).toMatchObject({
        round: SaleGroup.Extended,
        closing: [SaleGroup.Extended],
        sales: [{ id: 'coral_berry' }, { id: 'palm_oil' }],
      });
    });

    test('digs again after the last closing round', () => {
      const memory = selling(
        trip(minutesAgo(125), { closing: [SaleGroup.Extended] }),
        SaleGroup.Extended,
        [{ id: 'palm_oil', name: 'Пальмова олія', quantity: 2 }],
      );
      const next = onResult(memory, sold, shore());

      expect(next).toEqual({
        ...activeMiningDrill.initialMemory,
        stage: Stage.Depart,
      });
      expect(
        ask(activeMiningDrill, {
          world: shore({ cooldowns: cooldowns({ dig: later(60) }) }),
          memory: next,
        }),
      ).toEqual({
        kind: StepKind.Wait,
        reason: 'Shovel cooldown',
        until: later(60),
      });
    });
  });
});

describe('Active gathering', () => {
  const meadow = (overrides: Partial<PlayerWorld> = {}): PlayerWorld =>
    world({
      location: at(CurrentLocation.Meadow),
      profile: profile(1),
      occupation: {
        kind: Occupation.Gathering,
        endsAt: later(60 * 60),
        overdue: false,
      },
      ...overrides,
    });

  const gathered = (
    memory: ActiveTripMemory,
    result: CommandResult,
    input: PlayerWorld,
  ): ActiveTripMemory => {
    const next = activeGatheringDrill.onResult!(memory, result, input);

    if (isFailure(next)) {
      throw new Error(next.reason);
    }

    return next;
  };

  const herbs = inventory(
    item('flint', 'Кремінь', 9),
    item('mushroom', 'Гриб', 7),
    item('lavender', 'Лаванда', 2),
    item('carrot_seed', 'Насіння моркви', 4),
  );

  test('waits out the sickle, then gathers for two hours', () => {
    const resting = shore({ cooldowns: cooldowns({ gather: later(90) }) });

    expect(ask(activeGatheringDrill, { world: resting })).toEqual({
      kind: StepKind.Wait,
      reason: 'Sickle cooldown',
      until: later(90),
    });

    const step = ask(activeGatheringDrill, { world: shore() });

    expect(step.kind === StepKind.Command && step.request).toEqual({
      command: ResourcesCommands.Gather,
      args: ['120'],
    });
  });

  test('notes the inventory once the player is in the meadow', () => {
    const started = {
      ...ok(ResourcesCommands.Gather, CommandOutcome.Started),
      observedAt: NOW.toISOString(),
    };
    const snapshot = gathered(
      activeGatheringDrill.initialMemory,
      started,
      meadow(),
    );

    expect(snapshot.stage).toBe(Stage.Snapshot);
    expect(
      gathered(snapshot, counted, meadow({ inventory: herbs })),
    ).toMatchObject({
      stage: Stage.Trip,
      baseline: { flint: 9, mushroom: 7, lavender: 2, carrot_seed: 4 },
    });
  });

  test('sells meadow goods as its regular group, never mine goods', () => {
    const start = minutesAgo(16);
    const memory = trip(start, {
      baseline: { flint: 5, mushroom: 3 },
      dueAt: {
        [SaleGroup.Extended]: afterStart(start, 22),
        [SaleGroup.Regular]: afterStart(start, 16),
        [SaleGroup.Seeds]: afterStart(start, 31),
      },
    });

    expect(
      gathered(memory, counted, meadow({ inventory: herbs })).sales,
    ).toEqual([
      { id: 'mushroom', name: 'Гриб', quantity: 4 },
      { id: 'lavender', name: 'Лаванда', quantity: 2 },
    ]);
  });

  test('keeps waiting in the meadow and casts once back ashore', () => {
    const memory = trip(minutesAgo(20), {
      dueAt: {
        [SaleGroup.Extended]: afterStart(minutesAgo(20), 22),
        [SaleGroup.Regular]: afterStart(minutesAgo(20), 32),
        [SaleGroup.Seeds]: afterStart(minutesAgo(20), 31),
      },
    });

    expect(ask(activeGatheringDrill, { world: meadow(), memory }).kind).toBe(
      StepKind.Wait,
    );
    expect(
      commandOf(ask(activeGatheringDrill, { world: shore(), memory })),
    ).toBe(FishingCommands.FISHING);
  });
});
