import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import type { Commands } from '../../../shared/protocol/commands/commands.js';
import { DailiesCommands } from '../../../shared/protocol/commands/dailies.js';
import type { CommandResult } from '../../command-slot/command-result.js';
import {
  DailyTask,
  type DailyQuestOffer,
  type Fact,
  type PlayerWorld,
} from '../../world/world.types.js';
import {
  command,
  DrillKind,
  wait,
  type Drill,
  type DrillContext,
  type Step,
} from '../drill.js';
import { DAILY_SCHEDULES } from './daily-schedule.js';
import {
  addDays,
  gameDate,
  gameDayStart,
  type CalendarDate,
} from './game-day.js';

type Retry = { misses: number; at: string };

export type DailiesMemory = {
  // A task whose ask brought no proof back is asked again only after `at`.
  retries: Partial<Record<DailyTask, Retry>>;
  // The offers our own ask brought back. Offers someone else asked for are
  // never taken, even when the game posts them without an addressee.
  offersMessageId: string | null;
};

type Due = { task: DailyTask; at: Date; reason: string };

const TASKS = [DailyTask.Bonus, DailyTask.Wish, DailyTask.Quest];
const TASK_BY_COMMAND = new Map<Commands, DailyTask>([
  [DailiesCommands.BONUS, DailyTask.Bonus],
  [DailiesCommands.WISH, DailyTask.Wish],
  [DailiesCommands.QUEST, DailyTask.Quest],
]);
const LABELS: Record<DailyTask, string> = {
  [DailyTask.Bonus]: 'Daily bonus',
  [DailyTask.Wish]: 'Wish',
  [DailyTask.Quest]: 'Daily quest',
};
// Each further miss in a game day doubles the wait, up to an hour.
const RETRY_BASE_MS = 60_000;
const RETRY_FACTOR = 2;
const RETRY_MAX_MS = 3_600_000;
// Taken when none of the offers could be read.
const FIRST_OFFER = 1;

const INITIAL_MEMORY: DailiesMemory = { retries: {}, offersMessageId: null };

const isTake = (result: CommandResult): boolean =>
  (result.request.args?.length ?? 0) > 0;

// A take with a number the game does not offer brings the offers back.
const isAnswered = (result: CommandResult): boolean =>
  result.ok && !(isTake(result) && result.outcome === CommandOutcome.Offered);

// A fresh list of offers, asked for without a number.
const isOffers = (result: CommandResult): boolean =>
  result.ok && !isTake(result) && result.outcome === CommandOutcome.Offered;

// The lowest reward; the lower number wins a tie.
const cheapest = (offers: DailyQuestOffer[]): DailyQuestOffer | null =>
  offers.reduce<DailyQuestOffer | null>(
    (best, offer): DailyQuestOffer =>
      !best ||
      offer.reward < best.reward ||
      (offer.reward === best.reward && offer.number < best.number)
        ? offer
        : best,
    null,
  );

// A retry from an earlier game day no longer counts.
const retryOf = (
  memory: DailiesMemory,
  task: DailyTask,
  dayStart: Date,
): Retry | null => {
  const retry = memory.retries[task];

  return retry && Date.parse(retry.at) >= dayStart.getTime() ? retry : null;
};

// Today's slot, a later retry, or tomorrow's slot once the task is done.
const dueOf = (
  task: DailyTask,
  world: PlayerWorld,
  memory: DailiesMemory,
  today: CalendarDate,
): Due => {
  const dayStart = gameDayStart(today);
  const doneAt = world.dailies.doneAt[task];

  if (doneAt && doneAt >= dayStart) {
    return {
      task,
      at: DAILY_SCHEDULES[task](addDays(today, 1), world),
      reason: `${LABELS[task]} done for today`,
    };
  }

  const scheduledAt = DAILY_SCHEDULES[task](today, world);
  const retry = retryOf(memory, task, dayStart);

  if (retry && Date.parse(retry.at) > scheduledAt.getTime()) {
    return {
      task,
      at: new Date(retry.at),
      reason: `${LABELS[task]} retry`,
    };
  }

  return { task, at: scheduledAt, reason: `${LABELS[task]} due` };
};

// Other players' offers can be newer, so ours are looked up, not the latest.
const ownOffers = (
  world: PlayerWorld,
  messageId: string | null,
  dayStart: Date,
): Fact<DailyQuestOffer[]> | null =>
  world.dailies.questOffers.find(
    (offers): boolean =>
      offers.messageId === messageId && offers.observedAt >= dayStart,
  ) ?? null;

const questStep = (
  world: PlayerWorld,
  memory: DailiesMemory,
  dayStart: Date,
): Step => {
  const offers = ownOffers(world, memory.offersMessageId, dayStart);

  if (!offers) {
    return command(DailiesCommands.QUEST, 'Ask for the daily quest offers');
  }

  const offer = cheapest(offers.value);

  if (!offer) {
    return command(
      { command: DailiesCommands.QUEST, args: [String(FIRST_OFFER)] },
      'Take the first quest; the offers were unreadable',
    );
  }

  return command(
    { command: DailiesCommands.QUEST, args: [String(offer.number)] },
    `Take the cheapest quest: ${offer.title} (${offer.reward}💰)`,
  );
};

const taskStep = (
  task: DailyTask,
  world: PlayerWorld,
  memory: DailiesMemory,
  dayStart: Date,
): Step => {
  if (task === DailyTask.Quest) {
    return questStep(world, memory, dayStart);
  }

  return task === DailyTask.Bonus
    ? command(DailiesCommands.BONUS, 'Claim the daily bonus')
    : command(DailiesCommands.WISH, 'Make a wish');
};

const missed = (memory: DailiesMemory, task: DailyTask, now: Date): Retry => {
  const previous = retryOf(memory, task, gameDayStart(gameDate(now)));
  const misses = (previous?.misses ?? 0) + 1;
  const delayMs = Math.min(
    RETRY_BASE_MS * RETRY_FACTOR ** (misses - 1),
    RETRY_MAX_MS,
  );

  return { misses, at: new Date(now.getTime() + delayMs).toISOString() };
};

// Collects the daily bonus, the wish, and the daily quest once a game day.
// The game day starts at midnight in Kyiv; when each task is due is decided
// per task in DAILY_SCHEDULES.
export const dailiesDrill: Drill<DailiesMemory> = {
  id: 'dailies',
  name: 'Dailies',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: INITIAL_MEMORY,

  loop: (context: DrillContext<DailiesMemory>) => {
    const { world, memory, now } = context;
    const today = gameDate(now);
    const dues = TASKS.map((task): Due => dueOf(task, world, memory, today));
    const ready = dues.find((due): boolean => due.at <= now);

    if (ready) {
      return taskStep(ready.task, world, memory, gameDayStart(today));
    }

    const next = dues.reduce(
      (earliest, due): Due => (due.at < earliest.at ? due : earliest),
    );

    return wait(next.reason, next.at);
  },

  onResult: (memory, result, world) => {
    const task = TASK_BY_COMMAND.get(result.command);

    if (!task) {
      return memory;
    }

    const { [task]: _previous, ...otherRetries } = memory.retries;
    // Offers the world cannot find would only be asked for again at once, so
    // they count as a miss and wait like one.
    const lostOffers =
      isOffers(result) &&
      !ownOffers(
        world,
        result.messageId ?? null,
        gameDayStart(gameDate(world.now)),
      );
    const answered = isAnswered(result) && !lostOffers;
    const retries = answered
      ? otherRetries
      : { ...otherRetries, [task]: missed(memory, task, world.now) };

    if (task !== DailyTask.Quest) {
      return { ...memory, retries };
    }

    return {
      retries,
      offersMessageId:
        answered && isOffers(result) ? (result.messageId ?? null) : null,
    };
  },
};
