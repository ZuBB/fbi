import { MILLISECONDS_PER_MINUTE } from '../../../shared/constants/time.js';

// Dates are ISO strings, so the memory survives a restart as it is.
export type ExpeditioningMemory = {
  // Harvests a full inventory voided. The drill keeps room so this stays 0;
  // every wait reason shows it otherwise.
  voided: number;
  // Goods the market refused, by the name sent; never offered again.
  refusedSales: string[];
  // A sale changed the inventory: it is read again before the next decision.
  // A flag, not a time: the game's clock and the bot's need not agree.
  recount: boolean;
  // Commands in a row that brought no usable answer, the last of them, and
  // when the drill asks again.
  misses: number;
  missed: string | null;
  retryAt: string | null;
  // A launch that brought no clear answer may still have gone out, so the
  // status is asked before another launch.
  launchUnsure: boolean;
  // The harvest whose spare goods are being sold, by when it came in, and the
  // goods of it the market has answered for, by the name sent.
  haul: { at: string; offered: string[] } | null;
};

// Each further miss doubles the wait, up to half an hour.
const RETRY_BASE_MS = MILLISECONDS_PER_MINUTE;
const RETRY_FACTOR = 2;
const RETRY_MAX_MINUTES = 30;
const RETRY_MAX_MS = RETRY_MAX_MINUTES * MILLISECONDS_PER_MINUTE;
const HAUL = 'haul';
const HAULS = 'hauls';

export const INITIAL_MEMORY: ExpeditioningMemory = {
  voided: 0,
  refusedSales: [],
  recount: false,
  misses: 0,
  missed: null,
  retryAt: null,
  launchUnsure: false,
  haul: null,
};

export const dateOf = (value: string | null): Date | null =>
  value ? new Date(value) : null;

export const later = (time: Date, ms: number): Date =>
  new Date(time.getTime() + ms);

// A usable answer clears the misses.
export const answered = (memory: ExpeditioningMemory): ExpeditioningMemory => ({
  ...memory,
  misses: 0,
  missed: null,
  retryAt: null,
});

export const missed = (
  memory: ExpeditioningMemory,
  what: string,
  now: Date,
): ExpeditioningMemory => {
  const misses = memory.misses + 1;
  const delayMs = Math.min(
    RETRY_BASE_MS * RETRY_FACTOR ** (misses - 1),
    RETRY_MAX_MS,
  );

  return {
    ...memory,
    misses,
    missed: what,
    retryAt: later(now, delayMs).toISOString(),
  };
};

// The goods of the harvest that came in at `at` the market has answered for.
// A memory saved before hauls were sold has none.
export const offeredOf = (memory: ExpeditioningMemory, at: string): string[] =>
  memory.haul?.at === at ? memory.haul.offered : [];

// ' (1 haul lost to a full inventory)', or nothing.
export const voidedNote = (memory: ExpeditioningMemory): string =>
  memory.voided > 0
    ? ` (${memory.voided} ${memory.voided === 1 ? HAUL : HAULS} lost to a full inventory)`
    : '';
