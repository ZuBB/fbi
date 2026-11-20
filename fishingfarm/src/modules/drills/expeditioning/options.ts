import {
  ExpeditionId,
  ExpeditioningGoal,
  type ExpeditioningOptions,
  type ExpeditioningUntil,
} from '../../../shared/protocol/expeditions.js';
import { failure, isFailure, type Failure } from '../drill.js';

type Fields = Record<string, unknown>;

// Started without options: the drill picks the expedition and runs until the
// next level's goods are in the inventory, as the panel's defaults do.
export const DEFAULT_OPTIONS: ExpeditioningOptions = {
  expedition: null,
  until: { kind: ExpeditioningGoal.NextLevel },
};

const EXPEDITION_IDS: readonly unknown[] = Object.values(ExpeditionId);
const NOTHING = 'nothing';

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const shown = (value: unknown): string => JSON.stringify(value) ?? NOTHING;

const expeditionOf = (value: unknown): ExpeditionId | null | Failure => {
  if (value === undefined || value === null) {
    return null;
  }

  return EXPEDITION_IDS.includes(value)
    ? (value as ExpeditionId)
    : failure(`Unknown expedition: ${shown(value)}`);
};

const untilOf = (value: unknown): ExpeditioningUntil | Failure => {
  if (value === undefined || value === null) {
    return DEFAULT_OPTIONS.until;
  }

  const kind = isFields(value) ? value.kind : undefined;

  if (kind === ExpeditioningGoal.NextLevel) {
    return { kind: ExpeditioningGoal.NextLevel };
  }

  if (kind === ExpeditioningGoal.Stopped) {
    return { kind: ExpeditioningGoal.Stopped };
  }

  const count = isFields(value) ? value.count : undefined;

  if (kind !== ExpeditioningGoal.Count) {
    return failure(`Unknown goal: ${shown(value)}`);
  }

  return typeof count === 'number' && Number.isInteger(count) && count > 0
    ? { kind: ExpeditioningGoal.Count, count }
    : failure(`The count must be a whole number above 0: ${shown(count)}`);
};

// What the panel sends: `{ expedition: 'ruins' | null, until: { kind } }`,
// with `count` for a number of expeditions. Anything else refuses the start.
export const parseOptions = (
  value: unknown,
): ExpeditioningOptions | Failure => {
  if (value === undefined || value === null) {
    return DEFAULT_OPTIONS;
  }

  if (!isFields(value)) {
    return failure(`Options must be an object: ${shown(value)}`);
  }

  const expedition = expeditionOf(value.expedition);
  const until = untilOf(value.until);

  if (isFailure(expedition)) {
    return expedition;
  }

  return isFailure(until) ? until : { expedition, until };
};
