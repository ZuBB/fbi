import type { AppDatabase } from '../infra/db/client.js';
import {
  BuffsRepository,
  OccupationSnapshotsRepository,
  StatesRepository,
} from '../infra/db/index.js';
import {
  type CommandResponseScheduleMemory,
  syncMessageSchedulerCommandResponses,
} from '../modules/decider/command-response-schedules.js';
import { ensureWaterRecovery } from '../modules/decider/water-recovery.js';
import type { MessageScheduler } from '../modules/scheduler/index.js';
import { runtimeConfig } from '../shared/config/runtime.js';
import type { Logger } from '../shared/index.js';
import {
  PLAYER_WATER_POSITION_STATE,
  UNKNOWN_POSITION,
  parsePlayerWaterPositionState,
} from '../shared/protocol/player-water-position.js';

const DIGGING_VALUE = 'digging';
const GATHERING_VALUE = 'gathering';

export const STARTUP_ROUTINE_GROUPS = {
  critical: 'critical',
  required: 'required',
  baseline: 'baseline',
} as const;

type RunCriticalStartupRoutinesOptions = {
  commandResponseScheduleMemory: CommandResponseScheduleMemory;
  db: AppDatabase;
  logger: Logger;
  scheduler: MessageScheduler;
};

export const runCriticalStartupRoutines = async ({
  commandResponseScheduleMemory,
  db,
  logger,
  scheduler,
}: RunCriticalStartupRoutinesOptions): Promise<void> => {
  const statesRepository = new StatesRepository(db);
  const buffsRepository = new BuffsRepository(db);
  const states = await statesRepository.findCurrentStates();
  const targetPlayer = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();
  const waterPositionRow = states.find(
    (row): boolean =>
      row.object_type === PLAYER_WATER_POSITION_STATE &&
      row.player?.toLowerCase() === targetPlayer,
  );
  const waterPosition = waterPositionRow
    ? parsePlayerWaterPositionState(waterPositionRow.state)
    : null;
  const occupation = new OccupationSnapshotsRepository(db).findEffectivePrimary(
    runtimeConfig.chatter.senderUsername.toLowerCase(),
    new Date(scheduler.nowMs()),
  );
  ensureWaterRecovery(scheduler, waterPosition);

  await syncMessageSchedulerCommandResponses({
    fishingContext: {
      position: waterPosition?.position ?? UNKNOWN_POSITION,
      shoreEligible:
        occupation?.occupation_name !== DIGGING_VALUE &&
        occupation?.occupation_name !== GATHERING_VALUE,
    },
    findCurrentBuffs: () => buffsRepository.findAllCurrent(),
    logger,
    memory: commandResponseScheduleMemory,
    nowMs: scheduler.nowMs(),
    scheduler,
    states,
    statesRepository,
  });

  logger.info('Critical startup routines completed', {
    group: STARTUP_ROUTINE_GROUPS.critical,
    routines: ['scout', 'location-aware-fishing'],
  });
};
