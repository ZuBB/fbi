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
