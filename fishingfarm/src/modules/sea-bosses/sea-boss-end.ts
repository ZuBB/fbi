import type { SeaBossEnd, SeaBossRow } from '../../infra/db/index.js';
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../shared/constants/time.js';
import {
  DEFEATED_OUTCOME,
  FLED_OUTCOME,
  type SeaBossDefeatedState,
  type SeaBossFledState,
} from '../../shared/protocol/sea-boss.js';
import {
  describeBoss,
  type SeaBossContext,
  type SeaBossEvent,
} from './sea-boss-context.js';

// What the broadcast itself says; the rest comes from the event.
export type SeaBossEndFacts = Omit<
  SeaBossEnd,
  'endedAt' | 'endMessageId' | 'endText' | 'updatedAt'
>;

// Every boss so far fled exactly on time, give or take a few hundred ms.
const FLEE_TOLERANCE_SECONDS = 30;

const secondsBetween = (from: string, to: string): number =>
  (Date.parse(to) - Date.parse(from)) / MILLISECONDS_PER_SECOND;

export const toDefeatedEnd = (
  state: SeaBossDefeatedState,
): SeaBossEndFacts => ({
  outcome: DEFEATED_OUTCOME,
  participants: state.participants,
  rewardEach: state.rewardEach,
  topAttackers: state.top,
  damagePercent: null,
  rewardedFighters: null,
  minHitsForReward: null,
  penalizedIdlers: null,
  idlerPenalty: null,
});

export const toFledEnd = (state: SeaBossFledState): SeaBossEndFacts => ({
  outcome: FLED_OUTCOME,
  participants: null,
  rewardEach: null,
  topAttackers: null,
  damagePercent: state.damagePercent,
  rewardedFighters: state.rewardedFighters,
  minHitsForReward: state.minHits,
  penalizedIdlers: state.penalizedIdlers,
  idlerPenalty: state.idlerPenalty,
});

// A fled boss should have stayed as long as its announcement said.
const checkFleeTime = (
  context: SeaBossContext,
  boss: SeaBossRow,
  lastedSeconds: number,
): void => {
  if (boss.announced_minutes === null) return;

  const statedSeconds = boss.announced_minutes * SECONDS_PER_MINUTE;

  if (Math.abs(lastedSeconds - statedSeconds) > FLEE_TOLERANCE_SECONDS) {
    context.logger?.warn('Sea boss fled at another time than it announced', {
      ...describeBoss(boss),
      lastedSeconds,
      statedSeconds,
    });
  }
};

const logEnd = (
  context: SeaBossContext,
  boss: SeaBossRow,
  event: SeaBossEvent,
): void => {
  const fighters = context.bosses.listFighters(boss.id);
  const ours = fighters.filter((fighter) => fighter.playerId !== null);
  const lastedSeconds = secondsBetween(boss.appeared_at, event.occurredAt);
  const ended = context.bosses.findById(boss.id) ?? boss;

  context.logger?.info(`Sea boss ${ended.outcome}: ${boss.name}`, {
    ...describeBoss(boss),
    observedHp: ended.observed_hp,
    endedAt: event.occurredAt,
    lastedSeconds,
    participants: ended.participants,
    rewardEach: ended.reward_each,
    damagePercent: ended.damage_percent,
    rewardedFighters: ended.rewarded_fighters,
    penalizedIdlers: ended.penalized_idlers,
    idlerPenalty: ended.idler_penalty,
    hits: fighters.reduce((total, fighter) => total + fighter.hits, 0),
    damage: fighters.reduce((total, fighter) => total + fighter.damage, 0),
    ourPlayers: ours.length,
    ourDamage: ours.reduce((total, fighter) => total + fighter.damage, 0),
  });

  if (ended.outcome === FLED_OUTCOME) {
    checkFleeTime(context, boss, lastedSeconds);
  }
};

// A beaten or fled broadcast ends the latest boss, if it names that boss.
export const recordSeaBossEnd = (
  context: SeaBossContext,
  event: SeaBossEvent,
  name: string,
  facts: SeaBossEndFacts,
): void => {
  const { bosses, logger } = context;
  const boss = bosses.latestAppearedBy(event.occurredAt);
  const details = {
    messageId: event.messageId,
    name,
    outcome: facts.outcome,
    endedAt: event.occurredAt,
  };

  if (!boss) {
    logger?.warn('Sea boss end before any recorded boss', {
      ...details,
      message: event.text,
    });
    return;
  }
  if (boss.name !== name) {
    logger?.warn('Sea boss end names another boss', {
      ...describeBoss(boss),
      ...details,
      message: event.text,
    });
    return;
  }

  const stored = bosses.end(boss.id, {
    ...facts,
    endedAt: event.occurredAt,
    endMessageId: event.messageId,
    endText: event.text,
    updatedAt: context.now().toISOString(),
  });

  if (stored) {
    logEnd(context, boss, event);
  } else if (boss.end_message_id === event.messageId) {
    logger?.debug('Sea boss end already recorded', details);
  } else {
    logger?.warn('Sea boss ended again', {
      ...describeBoss(boss),
      ...details,
      firstOutcome: boss.outcome,
      firstEnd: boss.end_text,
      message: event.text,
    });
  }
};
