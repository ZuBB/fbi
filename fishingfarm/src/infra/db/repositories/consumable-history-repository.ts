import { eq, inArray, like, or } from 'drizzle-orm';

import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../../shared/constants/time.js';
import {
  playerBuffSource,
  type SourceBuffsState,
} from '../../../shared/protocol/current-buffs.js';
import {
  isRecipeId,
  RECIPE_DURATION_HOURS,
  type RecipeId,
} from '../../../shared/protocol/recipes.js';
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
const ACTIVE_VALUE = 'active';
const EXPIRED_VALUE = 'expired';
const MILLISECONDS_PER_HOUR =
  SECONDS_PER_MINUTE * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND;

const historyKey = (row: CookedConsumableHistoryRow): string =>
  `${row.consumable_kind}:${row.recipe_id}:${row.buff_type}`;

const insertApplication = (
  db: DbTransaction,
  state: SourceBuffsState,
  kind: ConsumableKind,
  recipeId: RecipeId,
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
          started_at: state.observedAt,
          status: ACTIVE_VALUE,
        })
        .onConflictDoNothing()
        .run();
  }
};

const expireElapsed = (db: DbTransaction, observedAt: string): void => {
  const observedAtMs = Date.parse(observedAt);
  const activeRows = db
    .select({
      id: cookedConsumablesHistory.id,
      recipeId: cookedConsumablesHistory.recipe_id,
      startedAt: cookedConsumablesHistory.started_at,
    })
    .from(cookedConsumablesHistory)
    .where(eq(cookedConsumablesHistory.status, ACTIVE_VALUE))
    .all();
  const expiredIds = activeRows
    .filter((row): boolean => {
      if (!isRecipeId(row.recipeId)) return false;
      const durationMs =
        RECIPE_DURATION_HOURS[row.recipeId] * MILLISECONDS_PER_HOUR;
      return Date.parse(row.startedAt) + durationMs <= observedAtMs;
    })
    .map((row): number => row.id);
  if (expiredIds.length > 0)
    db.update(cookedConsumablesHistory)
      .set({ status: EXPIRED_VALUE })
      .where(inArray(cookedConsumablesHistory.id, expiredIds))
      .run();
};

const syncCurrent = (db: DbTransaction, observedAt: string): void => {
  expireElapsed(db, observedAt);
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
    .where(eq(cookedConsumablesHistory.status, ACTIVE_VALUE))
    .orderBy(cookedConsumablesHistory.started_at, cookedConsumablesHistory.id)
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
  const [, kind, rawRecipeId] = match as [string, ConsumableKind, string];
  if (!isRecipeId(rawRecipeId)) return;
  db.transaction((tx): void => {
    insertApplication(tx, state, kind, rawRecipeId);
    syncCurrent(tx, state.observedAt);
  });
};

export const refreshConsumableProjection = (
  db: AppDatabase,
  observedAt: string,
): void => {
  db.transaction((tx): void => syncCurrent(tx, observedAt));
};
