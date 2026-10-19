import { eq } from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/index.js';
import { playerSettings } from '../../infra/db/schema.js';
import { aggressiveFishingDrill } from '../drills/aggressive-fishing.drill.js';
import { DrillKind } from '../drills/drill.js';
import { guildXpMiningDrill } from '../drills/guild-xp-mining.drill.js';
import { intelligenceDrill } from '../drills/intelligence.drill.js';
import { scoutingDrill } from '../drills/scouting/scouting.drill.js';
import type { Lifecycle } from './lifecycle.js';
import type { RunStore } from './run-store.js';

// What the legacy automation did, as drills: fish aggressively, scout, and
// keep information fresh.
const ADOPTED_DRILLS = [
  aggressiveFishingDrill.id,
  scoutingDrill.id,
  intelligenceDrill.id,
];

// Runs once per player, after the first successful startup in dispatcher mode.
// Later stops are explicit choices and survive restarts.
export class Adoption {
  constructor(
    private readonly db: AppDatabase,
    private readonly lifecycle: Lifecycle,
    private readonly runs: RunStore,
    private readonly playerId: string,
  ) {}

  apply(now: Date): void {
    const settings = this.db
      .select()
      .from(playerSettings)
      .where(eq(playerSettings.player_id, this.playerId))
      .get();

    if (settings?.background_defaults_applied === 1) {
      return;
    }

    // A blocking drill chosen during startup takes precedence over adoption.
    const blockingChosen = this.runs
      .active(this.playerId)
      .some((run): boolean => run.kind === DrillKind.Blocking);

    for (const drillId of ADOPTED_DRILLS) {
      if (!(blockingChosen && drillId === aggressiveFishingDrill.id)) {
        this.lifecycle.start(drillId, now);
      }
    }

    const values = {
      player_id: this.playerId,
      fallback_drill_id: guildXpMiningDrill.id,
      adopted_at: now.toISOString(),
      background_defaults_applied: 1,
      updated_at: now.toISOString(),
    };

    this.db
      .insert(playerSettings)
      .values(values)
      .onConflictDoUpdate({ target: playerSettings.player_id, set: values })
      .run();
  }
}
