import type { SeaBossRow } from '../../infra/db/index.js';
import {
  SeaBossOutcome,
  findSeaBossKindBySlug,
  toSeaBossLabel,
  type SeaBossHitState,
} from '../../shared/protocol/sea-boss.js';
import { normalizeLogin } from '../../shared/utils/twitch-login.js';
import {
  describeBoss,
  type SeaBossContext,
  type SeaBossEvent,
} from './sea-boss-context.js';

// The first hit names the boss's full health; it should be the announced one.
const checkFullHealth = (
  context: SeaBossContext,
  boss: SeaBossRow,
  hpMax: number,
): void => {
  const details = { ...describeBoss(boss), hitHpMax: hpMax };

  if (boss.hp === hpMax) {
    context.logger?.info('Sea boss health matches its announcement', details);
  } else {
    context.logger?.warn(
      'Sea boss health differs from its announcement',
      details,
    );
  }
};

// The boss a hit lands on: the latest one that had appeared by then, while it
// is still up. Null, with a warning, when there is none.
const findHitBoss = (
  context: SeaBossContext,
  event: SeaBossEvent,
  details: Record<string, unknown>,
): SeaBossRow | null => {
  const { bosses, logger } = context;
  const boss = bosses.latestAppearedBy(event.occurredAt);

  if (!event.addressee) {
    logger?.warn('Sea boss hit without a player', {
      ...details,
      message: event.text,
    });
    return null;
  }
  if (!boss) {
    logger?.warn('Sea boss hit before any recorded boss', details);
    return null;
  }
  // Its hits were summed and deleted already; this one would never be.
  if (boss.outcome !== SeaBossOutcome.Active) {
    logger?.warn('Sea boss hit after its end is left out', {
      ...describeBoss(boss),
      outcome: boss.outcome,
      ...details,
    });
    return null;
  }

  return boss;
};

const warnAboutOtherBoss = (
  context: SeaBossContext,
  boss: SeaBossRow,
  state: SeaBossHitState,
  details: Record<string, unknown>,
): void => {
  const marker = findSeaBossKindBySlug(boss.kind)?.marker;

  if (marker && state.marker && marker !== state.marker) {
    context.logger?.warn('Sea boss hit names another boss', {
      ...describeBoss(boss),
      ...details,
    });
  }
};

// Every player's hit waits in sea_boss_hits until its boss ends.
export const recordSeaBossHit = (
  context: SeaBossContext,
  event: SeaBossEvent,
  state: SeaBossHitState,
): void => {
  const { bosses, logger } = context;
  const details = {
    messageId: event.messageId,
    player: event.addressee,
    marker: state.marker,
    damage: state.damage,
    hpLeft: state.hpLeft,
    hpMax: state.hpMax,
    hitAt: event.occurredAt,
  };
  const boss = findHitBoss(context, event, details);

  if (!boss || !event.addressee) return;

  warnAboutOtherBoss(context, boss, state, details);

  const first = bosses.countHits(boss.id) === 0;
  const player = normalizeLogin(event.addressee);
  const recorded = bosses.recordHit({
    seaBossId: boss.id,
    messageId: event.messageId,
    player,
    damage: state.damage,
  });

  if (!recorded) {
    logger?.debug('Sea boss hit already recorded', details);
    return;
  }

  logger?.info(
    `${player} hit ${toSeaBossLabel(boss.kind)} for ${state.damage}: HP ${state.hpLeft}/${state.hpMax}`,
    { seaBossId: boss.id, ...details },
  );
  if (first) checkFullHealth(context, boss, state.hpMax);
};
