import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import {
  commands,
  FishingCommands,
} from '../../shared/protocol/commands/fishing.js';
import {
  type PlayerWaterPositionState,
  WATER_POSITION,
  WATER_RECOVERY_SERIES_ID,
} from '../../shared/protocol/player-water-position.js';
import type { MessageScheduler } from '../scheduler/index.js';

export const WATER_RECOVERY_SCHEDULE_ID = WATER_RECOVERY_SERIES_ID;
const INITIAL_RETRY_SECONDS = 3;
const FILLER_LEAD_SECONDS = 1;
const SERIES_SCHEDULE_TYPE = 'series';

export const stopWaterRecovery = (scheduler: MessageScheduler): void => {
  scheduler.timed.cancelSeries(WATER_RECOVERY_SCHEDULE_ID);
};

export const ensureWaterRecovery = (
  scheduler: MessageScheduler,
  state: PlayerWaterPositionState | null,
): void => {
  if (state?.position === WATER_POSITION) {
    stopWaterRecovery(scheduler);
    return;
  }
  const evidenceKey = state?.observedAt ?? 'unknown';
  scheduler.urgent.prependMessageToHead({
    message: commands[FishingCommands.SAIL].text,
    originOccurrenceId: `${WATER_RECOVERY_SCHEDULE_ID}:initial:${evidenceKey}`,
    originSeriesId: WATER_RECOVERY_SCHEDULE_ID,
  });
  if (
    scheduler.timed
      .list()
      .some((entry): boolean => entry.id === WATER_RECOVERY_SCHEDULE_ID)
  ) {
    return;
  }
  scheduler.timed.scheduleMessage(
    {
      message: commands[FishingCommands.SAIL].text,
      originSeriesId: WATER_RECOVERY_SCHEDULE_ID,
    },
    {
      id: WATER_RECOVERY_SCHEDULE_ID,
      reviveCancelled: true,
      schedule: {
        type: SERIES_SCHEDULE_TYPE,
        everySeconds: INITIAL_RETRY_SECONDS,
        startAt: new Date(
          scheduler.nowMs() +
            (INITIAL_RETRY_SECONDS - FILLER_LEAD_SECONDS) *
              MILLISECONDS_PER_SECOND,
        ),
      },
    },
    (): void => {},
  );
};
