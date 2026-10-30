import { sql } from 'drizzle-orm';

import {
  ObservationsRepository,
  type AppDatabase,
} from '../../infra/db/index.js';
import { MILLISECONDS_PER_DAY } from '../../shared/constants/time.js';
import type { Logger } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';

const RETENTION_DAYS = 7;
const PRUNE_INTERVAL_MS = 3_600_000;

// The observation log feeds reply matching and the latest-evidence reads; a
// week is far more than either needs.
export const createObservationRetentionService = (options: {
  db: AppDatabase;
  logger: Logger;
}): ServiceLifecycle => {
  const observations = new ObservationsRepository(options.db);
  let timer: ReturnType<typeof setInterval> | null = null;
  const prune = (): void => {
    const cutoff = new Date(Date.now() - RETENTION_DAYS * MILLISECONDS_PER_DAY);
    const removed = observations.pruneRecordedBefore(cutoff.toISOString());

    if (removed > 0) {
      options.logger.info(`Pruned old observations: ${removed}`);
    }

    // Keeps planner statistics current as the logs grow and shrink, so the
    // latest-evidence reads stay on their per-type index.
    options.db.run(sql`PRAGMA optimize`);
  };

  return {
    async start(): Promise<void> {
      prune();
      timer = setInterval(prune, PRUNE_INTERVAL_MS);
    },
    async stop(): Promise<void> {
      if (timer) {
        clearInterval(timer);
      }

      timer = null;
    },
  };
};
