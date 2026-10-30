import {
  playerBuffSource,
  type SourceBuffsState,
} from '../../../shared/protocol/current-buffs.js';
import { isRecipeId, type RecipeId } from '../../../shared/protocol/recipes.js';
import type { AppDatabase } from '../client.js';
import { cookedConsumablesHistory } from '../schema.js';

type DbTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];
type ConsumableKind = 'meal' | 'potion';

const insertApplication = (
  db: DbTransaction,
  playerId: string,
  state: SourceBuffsState,
  kind: ConsumableKind,
  recipeId: RecipeId,
  expiresAt: string,
): void => {
  for (const effect of state.effects) {
    const stackCount = Math.max(effect.stackCount, 1);
    const buffValue = stackCount > 1 ? effect.perStackValue : effect.value;
    for (let stackIndex = 1; stackIndex <= stackCount; stackIndex += 1)
      db.insert(cookedConsumablesHistory)
        .values({
          player: playerId,
          consumable_kind: kind,
          recipe_id: recipeId,
          buff_type: effect.type,
          buff_value: buffValue,
          stack_index: stackIndex,
          started_at: state.observedAt,
          expires_at: expiresAt,
        })
        .onConflictDoNothing()
        .run();
  }
};

export const recordConsumableApplication = (
  db: AppDatabase,
  playerId: string,
  state: SourceBuffsState,
): void => {
  const expiresAt = state.validTill;
  const match = playerBuffSource(state.source).match(
    /^recipes:(meal|potion):(.+)$/u,
  );
  if (!match || !expiresAt) return;
  const [, kind, rawRecipeId] = match as [string, ConsumableKind, string];
  if (!isRecipeId(rawRecipeId)) return;
  db.transaction((tx): void =>
    insertApplication(tx, playerId, state, kind, rawRecipeId, expiresAt),
  );
};
