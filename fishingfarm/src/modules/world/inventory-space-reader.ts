import type { ObservationsRepository } from '../../infra/db/index.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { isRecord, parseMeaning, toFact } from './observed-fact.js';
import type { Fact, InventorySpace } from './world.types.js';

const CAPACITY_KEY = 'capacity';

const count = (value: unknown, key: string): number | null => {
  const field = isRecord(value) ? value[key] : undefined;

  return typeof field === 'number' && Number.isInteger(field) ? field : null;
};

// The '(105/270)' of the latest `інв` reply; null when it did not say.
export const readInventorySpace = (
  observations: ObservationsRepository,
  playerId: string,
): Fact<InventorySpace> | null => {
  const row = observations.latest(playerId, [BotsMessageType.INVENTORY]);
  const meaning = parseMeaning(row);
  const capacity = isRecord(meaning) ? meaning[CAPACITY_KEY] : undefined;
  const used = count(capacity, 'used');
  const total = count(capacity, 'total');

  return row && used !== null && total !== null
    ? toFact(row, { used, total })
    : null;
};
