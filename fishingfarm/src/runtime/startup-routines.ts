import type { AppDatabase } from '../infra/db/client.js';
import { BuffsRepository, StatesRepository } from '../infra/db/index.js';
import {
  type CommandResponseScheduleMemory,
  syncMessageSchedulerCommandResponses,
} from '../modules/decider/command-response-schedules.js';
import type { MessageScheduler } from '../modules/scheduler/index.js';
import type { Logger } from '../shared/index.js';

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

  await syncMessageSchedulerCommandResponses({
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
    routines: ['scout', 'fishing'],
  });
};
