import type { SeaBossRow } from '../../infra/db/index.js';
import {
  ACTIVE_OUTCOME,
  type SeaBossHitState,
} from '../../shared/protocol/sea-boss.js';
import { normalizeLogin } from '../../shared/utils/twitch-login.js';
import {
  describeBoss,
  type SeaBossContext,
  type SeaBossEvent,
} from './sea-boss-context.js';

// The first hit names the boss's full health; later ones should agree.
const checkObservedHp = (
  context: SeaBossContext,
  boss: SeaBossRow,
  hpMax: number,
): void => {
  const { bosses, logger, now } = context;

  if (boss.observed_hp === null) {
    bosses.setObservedHp(boss.id, hpMax, now().toISOString());
    const details = { ...describeBoss(boss), observedHp: hpMax };

    if (boss.announced_hp === hpMax) {
      logger?.info('Sea boss health matches its announcement', details);
    } else {
      logger?.warn('Sea boss health differs from its announcement', details);
    }
    return;
  }

  if (boss.observed_hp !== hpMax) {
    logger?.warn('Sea boss full health changed during the fight', {
      ...describeBoss(boss),
      observedHp: boss.observed_hp,
      hitHpMax: hpMax,
    });
  }
};

// A hit should name the boss it lands on and come while that boss is up.
const warnAboutOddHit = (
  context: SeaBossContext,
  boss: SeaBossRow,
  state: SeaBossHitState,
  details: Record<string, unknown>,
): void => {
  if (boss.marker && state.marker && boss.marker !== state.marker) {
    context.logger?.warn('Sea boss hit names another boss', {
      ...describeBoss(boss),
      ...details,
    });
  }

  if (boss.outcome !== ACTIVE_OUTCOME) {
    context.logger?.warn('Sea boss hit after its end', {
      ...describeBoss(boss),
      outcome: boss.outcome,
      endedAt: boss.ended_at,
      ...details,
    });
  }
};

// Every player's hit goes on the latest boss that had appeared by then.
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
  const boss = bosses.latestAppearedBy(event.occurredAt);

  if (!event.addressee) {
    logger?.warn('Sea boss hit without a player', {
      ...details,
      message: event.text,
    });
    return;
  }
  if (!boss) {
    logger?.warn('Sea boss hit before any recorded boss', details);
    return;
  }

  warnAboutOddHit(context, boss, state, details);

  const recorded = bosses.recordHit({
    seaBossId: boss.id,
    messageId: event.messageId,
    playerLogin: normalizeLogin(event.addressee),
    playerId: context.findOwnPlayer(event.addressee),
    marker: state.marker,
    damage: state.damage,
    hpLeft: state.hpLeft,
    hpMax: state.hpMax,
    occurredAt: event.occurredAt,
    createdAt: context.now().toISOString(),
  });

  if (!recorded) {
    logger?.debug('Sea boss hit already recorded', details);
    return;
  }

  logger?.debug('Recorded a sea boss hit', { seaBossId: boss.id, ...details });
  checkObservedHp(context, boss, state.hpMax);
};
