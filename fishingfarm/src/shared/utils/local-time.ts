import { MILLISECONDS_PER_DAY } from '../constants/time.js';

const DEFAULT_PADDING_LENGTH = 2;
const MILLISECOND_PADDING_LENGTH = 3;
const DAYS_PER_WEEK = 7;
const ISO_WEEK_ANCHOR_DAY = 4;

const TEXT_0_VALUE = '0';
const ISO_DATE_TIME_SEPARATOR = 'T';
const TIME_SEPARATOR = ':';
const TEXT__VALUE = '.';

const pad = (value: number, length = DEFAULT_PADDING_LENGTH): string =>
  String(value).padStart(length, TEXT_0_VALUE);

const monthCodes = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;
const WARSAW_TIME_ZONE = 'Europe/Warsaw';
const warsawFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: WARSAW_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const warsawParts = (date: Date): Record<string, string> =>
  Object.fromEntries(
    warsawFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );

export const formatLocalTimestamp = (date = new Date()): string => {
  return [
    monthCodes[date.getMonth()],
    pad(date.getDate()),
    ISO_DATE_TIME_SEPARATOR,
    pad(date.getHours()),
    TIME_SEPARATOR,
    pad(date.getMinutes()),
    TIME_SEPARATOR,
    pad(date.getSeconds()),
    TEXT__VALUE,
    pad(date.getMilliseconds(), MILLISECOND_PADDING_LENGTH),
  ].join('');
};

export const formatLocalHourKey = (date = new Date()): string => {
  return [
    monthCodes[date.getMonth()],
    pad(date.getDate()),
    ISO_DATE_TIME_SEPARATOR,
    pad(date.getHours()),
  ].join('');
};

export const formatWarsawTimestamp = (date = new Date()): string => {
  const value = warsawParts(date);
  return `${monthCodes[Number(value.month) - 1]}${value.day}T${value.hour}:${value.minute}:${value.second}.${pad(date.getMilliseconds(), MILLISECOND_PADDING_LENGTH)}`;
};

export const getWarsawIsoWeek = (
  date = new Date(),
): { year: number; week: number } => {
  const parts = warsawParts(date);
  const localDay = new Date(
    Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)),
  );

  const day = localDay.getUTCDay() || DAYS_PER_WEEK;
  localDay.setUTCDate(localDay.getUTCDate() + ISO_WEEK_ANCHOR_DAY - day);
  const year = localDay.getUTCFullYear();
  const start = new Date(Date.UTC(year, 0, 1));
  return {
    year,
    week: Math.ceil(
      ((localDay.getTime() - start.getTime()) / MILLISECONDS_PER_DAY + 1) /
        DAYS_PER_WEEK,
    ),
  };
};

export const getWeeklyLogDirectoryName = (date = new Date()): string => {
  const { year, week } = getWarsawIsoWeek(date);
  return `logs-${year}-W${pad(week)}`;
};

export const getRunLogDirectoryName = (date: Date, startedAt: string): string =>
  `${getWeeklyLogDirectoryName(date)}-started-at-${startedAt}`;
