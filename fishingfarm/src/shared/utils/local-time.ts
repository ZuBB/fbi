const pad = (value: number, length = 2): string => String(value).padStart(length, '0');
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

const warsawParts = (date: Date): Record<string, string> => Object.fromEntries(
  warsawFormatter.formatToParts(date).map((part) => [part.type, part.value]),
);

export const formatLocalTimestamp = (date = new Date()): string => {
  return [
    monthCodes[date.getMonth()],
    pad(date.getDate()),
    'T',
    pad(date.getHours()),
    ':',
    pad(date.getMinutes()),
    ':',
    pad(date.getSeconds()),
    '.',
    pad(date.getMilliseconds(), 3),
  ].join('');
};

export const formatLocalHourKey = (date = new Date()): string => {
  return [
    monthCodes[date.getMonth()],
    pad(date.getDate()),
    'T',
    pad(date.getHours()),
  ].join('');
};

export const formatWarsawTimestamp = (date = new Date()): string => {
  const value = warsawParts(date);
  return `${monthCodes[Number(value.month) - 1]}${value.day}T${value.hour}:${value.minute}:${value.second}.${pad(date.getMilliseconds(), 3)}`;
};

export const getWarsawIsoWeek = (date = new Date()): { year: number; week: number } => {
  const parts = warsawParts(date);
  const localDay = new Date(Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
  ));
  const day = localDay.getUTCDay() || 7;
  localDay.setUTCDate(localDay.getUTCDate() + 4 - day);
  const year = localDay.getUTCFullYear();
  const start = new Date(Date.UTC(year, 0, 1));
  return {
    year,
    week: Math.ceil((((localDay.getTime() - start.getTime()) / 86_400_000) + 1) / 7),
  };
};

export const getWeeklyLogDirectoryName = (date = new Date()): string => {
  const { year, week } = getWarsawIsoWeek(date);
  return `logs-${year}-W${pad(week)}`;
};

export const getRunLogDirectoryName = (
  date: Date,
  startedAt: string,
): string => `${getWeeklyLogDirectoryName(date)}-started-at-${startedAt}`;
