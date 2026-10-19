import type { ObservationRow } from '../../infra/db/schema.js';
import type { Fact } from './world.types.js';

export const toFact = <T>(row: ObservationRow, value: T): Fact<T> => ({
  value,
  observedAt: new Date(row.occurred_at),
  messageId: row.message_id,
});

export const parseMeaning = (row: ObservationRow | null): unknown => {
  if (!row?.meaning) {
    return null;
  }

  try {
    return JSON.parse(row.meaning) as unknown;
  } catch {
    return null;
  }
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
