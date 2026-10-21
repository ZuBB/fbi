import { eq } from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/index.js';
import { playerSettings } from '../../infra/db/schema.js';
import { guildXpMiningDrill } from '../drills/guild-xp-mining.drill.js';
import { intelligenceDrill } from '../drills/intelligence.drill.js';
import { scoutingDrill } from '../drills/scouting/scouting.drill.js';
import type { Lifecycle } from './lifecycle.js';

// The background part of what the legacy automation did: scout and keep
// information fresh. Aggressive fishing is no longer adopted: guild XP mining
// is now the default blocking drill, started by the fallback, which would
// never start while an adopted blocking drill runs.
const ADOPTED_DRILLS = [scoutingDrill.id, intelligenceDrill.id];

// Runs once per player, after the first successful startup in dispatcher mode.
// Later stops are explicit choices and survive restarts.
export class Adoption {
  constructor(
    private readonly db: AppDatabase,
    private readonly lifecycle: Lifecycle,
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

    for (const drillId of ADOPTED_DRILLS) {
      this.lifecycle.start(drillId, now);
    }

    const values = {
      player_id: this.playerId,
      // The default blocking drill the fallback starts; see fallback.ts.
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
