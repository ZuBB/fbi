import { describe, expect, test } from 'bun:test';

import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import { DailiesCommands } from '../../../shared/protocol/commands/dailies.js';
import { OthersCommands } from '../../../shared/protocol/commands/others.js';
import {
  ResultReason,
  type CommandRequest,
  type CommandResult,
} from '../../command-slot/command-result.js';
import {
  DailyTask,
  type DailyQuestOffer,
  type Fact,
  type PlayerWorld,
} from '../../world/world.types.js';
import { dailiesDrill, type DailiesMemory } from '../dailies/dailies.drill.js';
import { gameDate, gameDayStart, zonedTime } from '../dailies/game-day.js';
import { DrillPhase, StepKind, type Failure, type Step } from '../drill.js';
import { world } from './world-fixture.js';

// Winter time: Kyiv is UTC+2 and Warsaw UTC+1, so the game day of 30 October
// starts at 29 Oct 22:00Z and its local morning is 30 Oct 09:00Z.
const DAY_START = new Date('2026-10-29T22:00:00.000Z');
const MORNING = new Date('2026-10-30T09:00:00.000Z');
const NEXT_MORNING = new Date('2026-10-31T09:00:00.000Z');
const minutes = (count: number, from = MORNING): Date =>
  new Date(from.getTime() + count * 60_000);

const memoryOf = (overrides: Partial<DailiesMemory> = {}): DailiesMemory => ({
  ...dailiesDrill.initialMemory,
  ...overrides,
});

const worldWith = (
  done: Partial<Record<DailyTask, Date>> = {},
  questOffers: PlayerWorld['dailies']['questOffers'] = [],
  now = MORNING,
): PlayerWorld =>
  world({
    now,
    dailies: {
      doneAt: {
        [DailyTask.Bonus]: done[DailyTask.Bonus] ?? null,
        [DailyTask.Wish]: done[DailyTask.Wish] ?? null,
        [DailyTask.Quest]: done[DailyTask.Quest] ?? null,
      },
      questOffers,
    },
  });

const offers = (
  value: DailyQuestOffer[],
  messageId = 'offers',
  observedAt = MORNING,
): Fact<DailyQuestOffer[]> => ({ value, observedAt, messageId });

const OFFERS: DailyQuestOffer[] = [
  { number: 1, title: 'Спіймай епічну рибу', reward: 360 },
  { number: 2, title: 'Видобути 10 каменю', reward: 480 },
  { number: 3, title: "Накопати 3 черв'яки", reward: 210 },
];
const ALL_BUT_QUEST = {
  [DailyTask.Bonus]: minutes(1),
  [DailyTask.Wish]: minutes(2),
};
const ALL_DONE = { ...ALL_BUT_QUEST, [DailyTask.Quest]: minutes(3) };

const step = (
  input: { world?: PlayerWorld; memory?: DailiesMemory; now?: Date } = {},
): Step =>
  dailiesDrill.loop({
    world: input.world ?? worldWith(),
    memory: input.memory ?? memoryOf(),
    run: { id: 'run', startedAt: DAY_START, phase: DrillPhase.Loop },
    now: input.now ?? MORNING,
  });

const requestOf = (value: Step): CommandRequest | null =>
  value.kind === StepKind.Command ? value.request : null;

const answered = (
  request: CommandRequest,
  outcome: CommandOutcome,
  messageId = 'reply',
): CommandResult => ({
  ok: true,
  executionId: 'execution',
  command: request.command,
  request,
  outcome,
  messageId,
  observedAt: MORNING.toISOString(),
});

const missed = (request: CommandRequest): CommandResult => ({
  ok: false,
  executionId: 'execution',
  command: request.command,
  request,
  reason: ResultReason.Timeout,
  outcome: null,
});

const afterResult = (
  result: CommandResult,
  memory = memoryOf(),
  now = MORNING,
  questOffers: PlayerWorld['dailies']['questOffers'] = [],
): DailiesMemory => {
  const next = dailiesDrill.onResult!(
    memory,
    result,
    worldWith({}, questOffers, now),
  );

  expect((next as Failure).failed).toBeUndefined();

  return next as DailiesMemory;
};

describe('game day', () => {
  test('starts at midnight in Kyiv', () => {
    const lateInWarsaw = new Date('2026-10-29T22:30:00.000Z');

    expect(gameDate(lateInWarsaw)).toEqual({ year: 2026, month: 10, day: 30 });
    expect(gameDayStart(gameDate(lateInWarsaw))).toEqual(DAY_START);
  });

  test('follows summer time in both zones', () => {
    const july = { year: 2026, month: 7, day: 15 };

    expect(gameDayStart(july)).toEqual(new Date('2026-07-14T21:00:00.000Z'));
    expect(zonedTime(july, 10, 0, 'Europe/Warsaw')).toEqual(
      new Date('2026-07-15T08:00:00.000Z'),
    );
  });

  test('crosses the switch to winter time', () => {
    // Summer time ends on 25 October 2026 at 03:00 local time.
    expect(
      zonedTime({ year: 2026, month: 10, day: 25 }, 10, 0, 'Europe/Warsaw'),
    ).toEqual(new Date('2026-10-25T09:00:00.000Z'));
    expect(
      zonedTime({ year: 2026, month: 10, day: 24 }, 10, 0, 'Europe/Warsaw'),
    ).toEqual(new Date('2026-10-24T08:00:00.000Z'));
  });
});

describe('Dailies', () => {
  test('waits for 10:00 in Warsaw', () => {
    expect(step({ now: minutes(-1) })).toEqual({
      kind: StepKind.Wait,
      reason: 'Daily bonus due',
      until: MORNING,
    });
  });

  test('claims the bonus, then wishes, then asks for quest offers', () => {
    expect(requestOf(step())).toEqual({ command: DailiesCommands.BONUS });
    expect(
      requestOf(step({ world: worldWith({ [DailyTask.Bonus]: minutes(1) }) })),
    ).toEqual({ command: DailiesCommands.WISH });
    expect(requestOf(step({ world: worldWith(ALL_BUT_QUEST) }))).toEqual({
      command: DailiesCommands.QUEST,
    });
  });

  test('catches up later the same day', () => {
    expect(requestOf(step({ now: minutes(9 * 60) }))).toEqual({
      command: DailiesCommands.BONUS,
    });
  });

  test('sleeps until the next local morning once everything is done', () => {
    expect(step({ world: worldWith(ALL_DONE), now: minutes(5) })).toEqual({
      kind: StepKind.Wait,
      reason: 'Daily bonus done for today',
      until: NEXT_MORNING,
    });
  });

  test('counts only what was done since midnight in Kyiv', () => {
    const beforeReset = new Date(DAY_START.getTime() - 60_000);
    const afterReset = new Date(DAY_START.getTime() + 60_000);

    expect(
      requestOf(step({ world: worldWith({ [DailyTask.Bonus]: beforeReset }) })),
    ).toEqual({ command: DailiesCommands.BONUS });
    expect(
      requestOf(step({ world: worldWith({ [DailyTask.Bonus]: afterReset }) })),
    ).toEqual({ command: DailiesCommands.WISH });
  });

  test('takes the offer that pays least', () => {
    const value = step({
      world: worldWith(ALL_BUT_QUEST, [offers(OFFERS)]),
      memory: memoryOf({ offersMessageId: 'offers' }),
    });

    expect(requestOf(value)).toEqual({
      command: DailiesCommands.QUEST,
      args: ['3'],
    });
    expect(value).toMatchObject({
      reason: "Take the cheapest quest: Накопати 3 черв'яки (210💰)",
    });
  });

  test('breaks a reward tie with the lower number', () => {
    const tied = [
      { number: 1, title: 'Спіймай 5 риб', reward: 300 },
      { number: 2, title: 'Зібрати 5 деревини', reward: 300 },
      { number: 3, title: 'Спіймай 15 риб', reward: 750 },
    ];

    expect(
      requestOf(
        step({
          world: worldWith(ALL_BUT_QUEST, [offers(tied)]),
          memory: memoryOf({ offersMessageId: 'offers' }),
        }),
      ),
    ).toEqual({ command: DailiesCommands.QUEST, args: ['1'] });
  });

  test('takes the first offer when none could be read', () => {
    expect(
      requestOf(
        step({
          world: worldWith(ALL_BUT_QUEST, [offers([])]),
          memory: memoryOf({ offersMessageId: 'offers' }),
        }),
      ),
    ).toEqual({ command: DailiesCommands.QUEST, args: ['1'] });
  });

  test('takes its own offers when another player got newer ones', () => {
    const others = [{ number: 1, title: 'Спіймай 5 риб', reward: 100 }];

    expect(
      requestOf(
        step({
          world: worldWith(ALL_BUT_QUEST, [
            offers(others, 'other', minutes(1)),
            offers(OFFERS),
          ]),
          memory: memoryOf({ offersMessageId: 'offers' }),
        }),
      ),
    ).toEqual({ command: DailiesCommands.QUEST, args: ['3'] });
  });

  test.each([
    ['someone else asked for', [offers(OFFERS, 'other')], 'offers'],
    [
      'came before the reset',
      [offers(OFFERS, 'offers', minutes(-60, DAY_START))],
      'offers',
    ],
    ['were never asked for', [offers(OFFERS)], null],
  ])('asks again for offers that %s', (_case, questOffers, offersMessageId) => {
    expect(
      requestOf(
        step({
          world: worldWith(ALL_BUT_QUEST, questOffers),
          memory: memoryOf({ offersMessageId }),
        }),
      ),
    ).toEqual({ command: DailiesCommands.QUEST });
  });

  test('keeps the offers its own ask brought back', () => {
    const ask = { command: DailiesCommands.QUEST };

    expect(
      afterResult(
        answered(ask, CommandOutcome.Offered, 'offers-1'),
        memoryOf(),
        MORNING,
        [offers(OFFERS, 'offers-1')],
      ),
    ).toEqual({ retries: {}, offersMessageId: 'offers-1' });
    expect(
      afterResult(
        answered(ask, CommandOutcome.Taken),
        memoryOf({ offersMessageId: 'offers-1' }),
      ),
    ).toEqual({ retries: {}, offersMessageId: null });
  });

  test('waits instead of asking again when its offers cannot be found', () => {
    const ask = { command: DailiesCommands.QUEST };
    const next = afterResult(
      answered(ask, CommandOutcome.Offered, 'offers-1'),
      memoryOf(),
      MORNING,
      [offers(OFFERS, 'someone-else')],
    );

    expect(next).toEqual({
      retries: {
        [DailyTask.Quest]: { misses: 1, at: minutes(1).toISOString() },
      },
      offersMessageId: null,
    });
    expect(step({ world: worldWith(ALL_BUT_QUEST), memory: next })).toEqual({
      kind: StepKind.Wait,
      reason: 'Daily quest retry',
      until: minutes(1),
    });
  });

  test('counts a take that brings the offers back as a miss', () => {
    const take = { command: DailiesCommands.QUEST, args: ['5'] };
    const next = afterResult(
      answered(take, CommandOutcome.Offered),
      memoryOf({ offersMessageId: 'offers-1' }),
    );

    expect(next).toEqual({
      retries: {
        [DailyTask.Quest]: { misses: 1, at: minutes(1).toISOString() },
      },
      offersMessageId: null,
    });
    expect(
      step({ world: worldWith(ALL_BUT_QUEST, [offers(OFFERS)]), memory: next }),
    ).toEqual({
      kind: StepKind.Wait,
      reason: 'Daily quest retry',
      until: minutes(1),
    });
  });

  test('waits longer after each miss in a day, up to an hour', () => {
    const bonus = { command: DailiesCommands.BONUS };
    let memory = memoryOf();
    const delays: number[] = [];

    for (let miss = 0; miss < 8; miss += 1) {
      memory = afterResult(missed(bonus), memory);
      delays.push(
        (Date.parse(memory.retries[DailyTask.Bonus]!.at) - MORNING.getTime()) /
          60_000,
      );
    }

    expect(delays).toEqual([1, 2, 4, 8, 16, 32, 60, 60]);
    expect(
      afterResult(answered(bonus, CommandOutcome.Claimed), memory),
    ).toEqual(memoryOf());
  });

  test('forgets misses from an earlier game day', () => {
    const memory = memoryOf({
      retries: {
        [DailyTask.Bonus]: {
          misses: 5,
          at: minutes(-30, DAY_START).toISOString(),
        },
      },
    });

    expect(requestOf(step({ memory }))).toEqual({
      command: DailiesCommands.BONUS,
    });
    expect(
      afterResult(missed({ command: DailiesCommands.BONUS }), memory).retries,
    ).toEqual({
      [DailyTask.Bonus]: { misses: 1, at: minutes(1).toISOString() },
    });
  });

  test('ignores results of other commands', () => {
    const memory = memoryOf({ offersMessageId: 'offers-1' });

    expect(
      afterResult(
        answered({ command: OthersCommands.WEATHER }, CommandOutcome.Answered),
        memory,
      ),
    ).toBe(memory);
  });
});
