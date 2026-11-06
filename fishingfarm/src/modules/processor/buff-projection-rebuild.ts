import {
  BuffsRepository,
  PlayersRepository,
  StatesRepository,
  type AppDatabase,
} from '../../infra/db/index.js';
import type { StatesTable } from '../../infra/db/schema.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import {
  PLAYER_BUFFS_STATE,
  TWO_DAY_EVENT_STATE,
  BOAT_STATE,
  SOURCE_BUFFS_STATE_PREFIX,
  isPlayerBuffsState,
  isSourceBuffsState,
  isTwoDayEventState,
  twoDayEventCooldownPercent,
  type SourceBuffsState,
} from '../../shared/protocol/current-buffs.js';
import type { Logger } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';

const BOAT_VALUE = 'boat';
const TEMPORARY_VALUE = 'temporary';

const parseStoredState = (row: StatesTable | undefined): unknown => {
  if (!row) return null;
  try {
    return JSON.parse(row.state) as unknown;
  } catch {
    return null;
  }
};

const shouldProjectSourceState = (
  source: SourceBuffsState,
  row: StatesTable,
  playerRow: StatesTable | undefined,
): boolean =>
  source.mode !== TEMPORARY_VALUE &&
  (!playerRow || row.changed_at > playerRow.changed_at);

const collectSourceEffects = (
  playerStates: StatesTable[],
  playerRow: StatesTable | undefined,
  boatRow: StatesTable | undefined,
): Map<string, SourceBuffsState['effects']> => {
  const sourceEffects = new Map<string, SourceBuffsState['effects']>();
  for (const row of playerStates) {
    if (!row.object_type.startsWith(SOURCE_BUFFS_STATE_PREFIX)) continue;
    const source = parseStoredState(row);
    if (!isSourceBuffsState(source)) continue;
    if (!shouldProjectSourceState(source, row, playerRow)) continue;
    sourceEffects.set(source.source, [
      ...(sourceEffects.get(source.source) ?? []),
      ...source.effects,
    ]);
  }
  const boat = parseStoredState(boatRow);
  if (
    boat &&
    typeof boat === 'object' &&
    Array.isArray((boat as { effects?: unknown }).effects)
  ) {
    sourceEffects.set(
      BOAT_VALUE,
      (boat as { effects: SourceBuffsState['effects'] }).effects,
    );
  }
  return sourceEffects;
};

const rebuildPlayerProjection = (
  states: StatesTable[],
  repository: BuffsRepository,
  playerId: string,
): void => {
  const playerStates = states.filter(
    (row): boolean => row.player?.toLowerCase() === playerId,
  );
  const findRow = (objectType: string): StatesTable | undefined =>
    playerStates.find((row): boolean => row.object_type === objectType);
  const playerRow = findRow(PLAYER_BUFFS_STATE);
  const player = parseStoredState(playerRow);
  repository.replacePlayerProjection(
    playerId,
    isPlayerBuffsState(player) ? player.effects : [],
  );
  const sourceEffects = collectSourceEffects(
    playerStates,
    playerRow,
    findRow(BOAT_STATE),
  );
  for (const [source, effects] of sourceEffects)
    repository.replaceSourceProjection(playerId, source, effects);
};

// Rebuilds every player's projection from their own stored states, plus the
// channel-wide two-day event.
export const rebuildBuffProjections = (
  states: StatesTable[],
  repository: BuffsRepository,
  playerIds: readonly string[],
): void => {
  repository.deleteLegacyConsumableSnapshots();
  for (const playerId of playerIds) {
    rebuildPlayerProjection(states, repository, playerId);
  }
  const event = parseStoredState(
    states.find((row): boolean => row.object_type === TWO_DAY_EVENT_STATE),
  );
  repository.replaceTwoDayEventProjection(
    isTwoDayEventState(event) ? twoDayEventCooldownPercent(event) : null,
  );
};

// The world computes cooldowns from these projections, so they are rebuilt
// from the stored states on a timer as well as by the processor.
export const createBuffProjectionService = (options: {
  db: AppDatabase;
  logger: Logger;
}): ServiceLifecycle => {
  const buffs = new BuffsRepository(options.db);
  const players = new PlayersRepository(options.db);
  const states = new StatesRepository(options.db);
  let timer: ReturnType<typeof setInterval> | null = null;
  const rebuild = async (): Promise<void> => {
    rebuildBuffProjections(
      await states.findCurrentStates(),
      buffs,
      players.list().map((player): string => player.id),
    );
  };

  return {
    async start(): Promise<void> {
      await rebuild();
      timer = setInterval((): void => {
        void rebuild().catch((error): void =>
          options.logger.error('Failed to rebuild buff projections', error),
        );
      }, runtimeConfig.background.pollIntervalMs);
    },
    async stop(): Promise<void> {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
};
