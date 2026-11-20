import type { SeaBossClosing, SeaBossRow } from '../../infra/db/index.js';
import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import {
  ACTIVE_OUTCOME,
  DEFEATED_OUTCOME,
  FLED_OUTCOME,
  findSeaBossKindByName,
  toSeaBossLabel,
  type SeaBossAttacker,
} from '../../shared/protocol/sea-boss.js';
import {
  describeBoss,
  type SeaBossContext,
  type SeaBossEvent,
} from './sea-boss-context.js';
import {
  compareWithTop,
  findKillingBlow,
  summarizeHits,
  type SeaBossHit,
} from './sea-boss-stats.js';

type SeaBossEndOutcome = typeof DEFEATED_OUTCOME | typeof FLED_OUTCOME;

// Every boss so far fled exactly on time, give or take a few seconds.
const FLEE_TOLERANCE_SECONDS = 30;

const secondsBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / MILLISECONDS_PER_SECOND);

// A fled boss should have stayed as long as its announcement said.
const checkFleeTime = (
  context: SeaBossContext,
  boss: SeaBossRow,
  livedSeconds: number,
): void => {
  if (boss.stated_seconds === null) return;

  if (Math.abs(livedSeconds - boss.stated_seconds) > FLEE_TOLERANCE_SECONDS) {
    context.logger?.warn('Sea boss fled at another time than it announced', {
      ...describeBoss(boss),
      livedSeconds,
    });
  }
};

// The victory lists the top players with what the game counted; the killing
// hit gets no hit reply, so its damage is the one shortfall.
const withKillingBlow = (
  context: SeaBossContext,
  boss: SeaBossRow,
  hits: SeaBossHit[],
  top: SeaBossAttacker[],
): SeaBossHit[] => {
  const differences = compareWithTop(hits, top);
  const blow = findKillingBlow(differences);
  const details = { ...describeBoss(boss), differences };

  if (blow) {
    context.logger?.info(
      `Added the killing blow: ${blow.player} for ${blow.damage}`,
      details,
    );
    return [...hits, blow];
  }
  if (differences.length > 0) {
    context.logger?.warn(
      'Sea boss hits seen differ from the victory beyond one killing blow',
      details,
    );
  }

  return hits;
};

// Ends an active boss: its hits become each player's stats and are deleted.
export const closeSeaBoss = (
  context: SeaBossContext,
  boss: SeaBossRow,
  closing: SeaBossClosing,
  extraHits: (hits: SeaBossHit[]) => SeaBossHit[] = (hits) => hits,
): boolean => {
  const { bosses, logger } = context;
  const hits = extraHits(
    bosses.listHits(boss.id).map(({ player, damage }) => ({ player, damage })),
  );
  const stats = summarizeHits(hits);
  const closed = bosses.close(boss.id, closing, stats);

  if (closed) {
    logger?.info(`Sea boss ${closing.outcome}: ${toSeaBossLabel(boss.kind)}`, {
      ...describeBoss(boss),
      ...closing,
      hits: hits.length,
      damage: hits.reduce((total, hit) => total + hit.damage, 0),
      players: stats,
    });
  }

  return closed;
};

// A beaten or fled broadcast ends the latest boss, if it names that boss.
export const recordSeaBossEnd = (
  context: SeaBossContext,
  event: SeaBossEvent,
  name: string,
  outcome: SeaBossEndOutcome,
  top: SeaBossAttacker[],
): void => {
  const { bosses, logger } = context;
  const boss = bosses.latestAppearedBy(event.occurredAt);
  const details = {
    messageId: event.messageId,
    name,
    outcome,
    endedAt: event.occurredAt,
    message: event.text,
  };
  const kind = findSeaBossKindByName(name)?.slug ?? name;

  if (!boss) {
    logger?.warn('Sea boss end before any recorded boss', details);
    return;
  }
  if (boss.kind !== kind) {
    logger?.warn('Sea boss end names another boss', {
      ...describeBoss(boss),
      ...details,
    });
    return;
  }
  // A retried message, or a second end broadcast as on 2026-07-09.
  if (boss.outcome !== ACTIVE_OUTCOME) {
    logger?.info('Sea boss had ended already; this end is left out', {
      ...describeBoss(boss),
      firstOutcome: boss.outcome,
      ...details,
    });
    return;
  }

  const livedSeconds = secondsBetween(boss.appeared_at, event.occurredAt);

  closeSeaBoss(context, boss, { outcome, livedSeconds }, (hits) =>
    outcome === DEFEATED_OUTCOME
      ? withKillingBlow(context, boss, hits, top)
      : hits,
  );
  if (outcome === FLED_OUTCOME) checkFleeTime(context, boss, livedSeconds);
};
