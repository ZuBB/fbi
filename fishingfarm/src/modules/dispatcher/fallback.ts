import { eq } from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/index.js';
import { playerSettings } from '../../infra/db/schema.js';
import { DrillKind } from '../drills/drill.js';
import { guildXpMiningDrill } from '../drills/guild-xp-mining.drill.js';
import type { Lifecycle } from './lifecycle.js';
import type { RunStore } from './run-store.js';
import { RunStatus } from './run.types.js';

// How long after Initial succeeds a player without a blocking drill waits.
// Reduced from the requirements' ten minutes after bot startup to two minutes
// after Initial, so the default drill starts soon after every restart.
const FALLBACK_DELAY_MS = 120_000;

// The blocking drill a player gets when nothing else was chosen. It starts
// once per boot, after Initial succeeds; any blocking drill seen during this
// boot, even one stopped later, is a choice and disables it.
export class Fallback {
  private decided = false;

  constructor(
    private readonly db: AppDatabase,
    private readonly lifecycle: Lifecycle,
    private readonly runs: RunStore,
    private readonly playerId: string,
  ) {}

  apply(now: Date): void {
    if (this.decided) {
      return;
    }

    if (
      this.runs
        .active(this.playerId)
        .some((run): boolean => run.kind === DrillKind.Blocking)
    ) {
      this.decided = true;
      return;
    }

    const startup = this.lifecycle.startupRun();
    const succeededAt = startup?.endedAt?.getTime();

    if (
      startup?.status !== RunStatus.Completed ||
      succeededAt === undefined ||
      now.getTime() < succeededAt + FALLBACK_DELAY_MS
    ) {
      return;
    }

    this.decided = true;
    this.lifecycle.start(this.fallbackDrillId(), now);
  }

  // Guild XP mining is the default blocking drill: first adoption records it
  // per player, and a player without settings gets it as well.
  private fallbackDrillId(): string {
    const settings = this.db
      .select({ drillId: playerSettings.fallback_drill_id })
      .from(playerSettings)
      .where(eq(playerSettings.player_id, this.playerId))
      .get();

    return settings?.drillId ?? guildXpMiningDrill.id;
  }
}
