import { gt, like, or } from 'drizzle-orm';

import {
  playerBuffSource,
  type SourceBuffsState,
} from '../../../shared/protocol/current-buffs.js';
import type { AppDatabase } from '../client.js';
import {
  cookedConsumablesHistory,
  currentBuffs,
  type CookedConsumableHistoryRow,
} from '../schema.js';

type DbTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];
type ConsumableKind = 'meal' | 'potion';

const MEAL_SOURCE_PATTERN = 'recipes:meal:%';
const POTION_SOURCE_PATTERN = 'recipes:potion:%';
const PERCENT_VALUE = 'percent';

const historyKey = (row: CookedConsumableHistoryRow): string =>
  `${row.consumable_kind}:${row.recipe_id}:${row.buff_type}`;

const insertApplication = (
  db: DbTransaction,
  state: SourceBuffsState,
  kind: ConsumableKind,
  recipeId: string,
  expiresAt: string,
): void => {
  for (const effect of state.effects) {
    const stackCount = Math.max(effect.stackCount, 1);
    const buffValue = stackCount > 1 ? effect.perStackValue : effect.value;
    for (let stackIndex = 1; stackIndex <= stackCount; stackIndex += 1)
      db.insert(cookedConsumablesHistory)
        .values({
          consumable_kind: kind,
          recipe_id: recipeId,
          buff_type: effect.type,
          buff_value: buffValue,
          stack_index: stackIndex,
          applied_at: state.observedAt,
          expires_at: expiresAt,
        })
        .onConflictDoNothing()
        .run();
  }
};

const syncCurrent = (db: DbTransaction, observedAt: string): void => {
  db.delete(currentBuffs)
    .where(
      or(
        like(currentBuffs.buff_source, MEAL_SOURCE_PATTERN),
        like(currentBuffs.buff_source, POTION_SOURCE_PATTERN),
      ),
    )
    .run();
  const rows = db
    .select()
    .from(cookedConsumablesHistory)
    .where(gt(cookedConsumablesHistory.expires_at, observedAt))
    .orderBy(cookedConsumablesHistory.applied_at, cookedConsumablesHistory.id)
    .all();
  const totals = new Map<string, number>();
  for (const row of rows)
    totals.set(historyKey(row), (totals.get(historyKey(row)) ?? 0) + 1);
  const indexes = new Map<string, number>();
  for (const row of rows) {
    if (row.buff_value === 0) continue;
    const key = historyKey(row);
    const index = (indexes.get(key) ?? 0) + 1;
    indexes.set(key, index);
    const suffix = (totals.get(key) ?? 0) > 1 ? `:stack-${index}` : '';
    db.insert(currentBuffs)
      .values({
        buff_source: `recipes:${row.consumable_kind}:${row.recipe_id}${suffix}`,
        buff_type: row.buff_type,
        buff_operation: PERCENT_VALUE,
        buff_value: row.buff_value,
      })
      .run();
  }
};

export const recordConsumableApplication = (
  db: AppDatabase,
  state: SourceBuffsState,
): void => {
  const match = playerBuffSource(state.source).match(
    /^recipes:(meal|potion):(.+)$/u,
  );
  if (!match || !state.validTill) return;
  const [, kind, recipeId] = match as [string, ConsumableKind, string];
  const expiresAt = state.validTill;
  db.transaction((tx): void => {
    insertApplication(tx, state, kind, recipeId, expiresAt);
    syncCurrent(tx, state.observedAt);
  });
};

export const refreshConsumableProjection = (
  db: AppDatabase,
  observedAt: string,
): void => {
  db.transaction((tx): void => syncCurrent(tx, observedAt));
};
