import { and, eq, inArray, isNull, like, ne, or } from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/index.js';
import { outgoingCommands, scheduledActions } from '../../infra/db/schema.js';
import { WATER_RECOVERY_SERIES_ID } from '../../shared/protocol/player-water-position.js';
import { PERMANENT_SCHEDULE_IDS } from '../decider/permanent-schedules.js';

const LEGACY_SERIES = [
  PERMANENT_SCHEDULE_IDS.hourlyWeather,
  PERMANENT_SCHEDULE_IDS.continuousScout,
  PERMANENT_SCHEDULE_IDS.continuousFishing,
  WATER_RECOVERY_SERIES_ID,
];
const LEGACY_SCHEDULE_PATTERN = 'scout-relocation:%';
const LEGACY_OCCURRENCE_PATTERNS = [
  'full-boat-return:%',
  `${WATER_RECOVERY_SERIES_ID}:%`,
  'filler:scout:%',
  'occ:scout-relocation:%',
];
const ACTIVE_VALUE = 'active';
const COMPLETED_VALUE = 'completed';
const PENDING_VALUE = 'pending';
const CANCELLED_VALUE = 'cancelled';
const EMERGENCY_LANE = 'emergency';

export type RetiredLegacyWork = { schedules: number; commands: number };

// Two automation systems must never run at once. Legacy schedules are marked
// completed, not cancelled, so legacy mode can recreate them if it returns.
// Manual, emergency, and maintenance work is left alone.
export const retireLegacyAutomation = (db: AppDatabase): RetiredLegacyWork =>
  db.transaction((): RetiredLegacyWork => {
    const schedules = db
      .update(scheduledActions)
      .set({ status: COMPLETED_VALUE })
      .where(
        and(
          eq(scheduledActions.status, ACTIVE_VALUE),
          or(
            inArray(scheduledActions.id, LEGACY_SERIES),
            like(scheduledActions.id, LEGACY_SCHEDULE_PATTERN),
          ),
        ),
      )
      .run().changes;
    const commands = db
      .update(outgoingCommands)
      .set({ status: CANCELLED_VALUE })
      .where(
        and(
          eq(outgoingCommands.status, PENDING_VALUE),
          isNull(outgoingCommands.execution_id),
          ne(outgoingCommands.lane, EMERGENCY_LANE),
          or(
            inArray(outgoingCommands.origin_series_id, LEGACY_SERIES),
            like(outgoingCommands.origin_series_id, LEGACY_SCHEDULE_PATTERN),
            ...LEGACY_OCCURRENCE_PATTERNS.map((pattern) =>
              like(outgoingCommands.origin_occurrence_id, pattern),
            ),
          ),
        ),
      )
      .run().changes;

    return { schedules, commands };
  });
