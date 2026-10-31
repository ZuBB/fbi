import { MILLISECONDS_PER_SECOND } from '../../../shared/constants/time.js';

// A calendar date, without a time zone.
export type CalendarDate = { year: number; month: number; day: number };

type WallClock = CalendarDate & {
  hour: number;
  minute: number;
  second: number;
};

// The game starts a new day at midnight in Kyiv.
const GAME_TIME_ZONE = 'Europe/Kyiv';

const formatters = new Map<string, Intl.DateTimeFormat>();

const formatterFor = (timeZone: string): Intl.DateTimeFormat => {
  const cached = formatters.get(timeZone);

  if (cached) {
    return cached;
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  formatters.set(timeZone, formatter);

  return formatter;
};

const wallClock = (instant: Date, timeZone: string): WallClock => {
  const parts = Object.fromEntries(
    formatterFor(timeZone)
      .formatToParts(instant)
      .map((part): [string, string] => [part.type, part.value]),
  );

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
};

// How far the time zone's clock is ahead of UTC at this instant.
const offsetMs = (instantMs: number, timeZone: string): number => {
  const wholeSecondMs =
    Math.floor(instantMs / MILLISECONDS_PER_SECOND) * MILLISECONDS_PER_SECOND;
  const clock = wallClock(new Date(wholeSecondMs), timeZone);

  return (
    Date.UTC(
      clock.year,
      clock.month - 1,
      clock.day,
      clock.hour,
      clock.minute,
      clock.second,
    ) - wholeSecondMs
  );
};

// The instant a clock in the time zone shows this date and time. The second
// pass corrects the offset when a DST change falls between the two guesses.
export const zonedTime = (
  date: CalendarDate,
  hour: number,
  minute: number,
  timeZone: string,
): Date => {
  const asUtcMs = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  const firstGuessMs = asUtcMs - offsetMs(asUtcMs, timeZone);

  return new Date(asUtcMs - offsetMs(firstGuessMs, timeZone));
};

export const addDays = (date: CalendarDate, days: number): CalendarDate => {
  const shifted = new Date(
    Date.UTC(date.year, date.month - 1, date.day + days),
  );

  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
};

// The game day this instant belongs to.
export const gameDate = (instant: Date): CalendarDate => {
  const { year, month, day } = wallClock(instant, GAME_TIME_ZONE);

  return { year, month, day };
};

export const gameDayStart = (date: CalendarDate): Date =>
  zonedTime(date, 0, 0, GAME_TIME_ZONE);
