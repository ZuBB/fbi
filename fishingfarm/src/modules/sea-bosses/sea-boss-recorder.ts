import { SeaBossesRepository, type AppDatabase } from '../../infra/db/index.js';
import { SECONDS_PER_MINUTE } from '../../shared/constants/time.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import {
  DEFEATED_OUTCOME,
  findSeaBossKindByName,
  FLED_OUTCOME,
  UNKNOWN_OUTCOME,
  type SeaBossAppearedState,
  type SeaBossDefeatedState,
  type SeaBossFledState,
  type SeaBossHitState,
} from '../../shared/protocol/sea-boss.js';
import type { Logger } from '../../shared/services/logger.js';
import {
  describeBoss,
  type SeaBossContext,
  type SeaBossEvent,
} from './sea-boss-context.js';
import { closeSeaBoss, recordSeaBossEnd } from './sea-boss-end.js';
import { recordSeaBossHit } from './sea-boss-hit.js';

export type { SeaBossEvent } from './sea-boss-context.js';

export type SeaBossRecorder = {
  record(event: SeaBossEvent): void;
};

export const SEA_BOSS_MESSAGE_TYPES: ReadonlySet<string> = new Set([
  BotsMessageType.SEA_MONSTER,
  BotsMessageType.SEA_MONSTER_TOOK_HIT,
  BotsMessageType.SEA_MONSTER_DEFEATED,
  BotsMessageType.SEA_MONSTER_FLED,
]);

const NO_TOP: [] = [];

// A boss still active when a later one appears never had its end seen. Its
// hits so far still become stats, so none are left behind.
const closeStaleBosses = (
  context: SeaBossContext,
  event: SeaBossEvent,
  name: string,
): void => {
  for (const stale of context.bosses.listActiveBefore(event.occurredAt)) {
    context.logger?.warn('Sea boss replaced before its end was seen', {
      ...describeBoss(stale),
      replacedBy: name,
      replacedAt: event.occurredAt,
    });
    closeSeaBoss(context, stale, {
      outcome: UNKNOWN_OUTCOME,
      livedSeconds: null,
    });
  }
};

const recordAppearance = (
  context: SeaBossContext,
  event: SeaBossEvent,
  state: SeaBossAppearedState,
): void => {
  const { bosses, logger } = context;
  const kind = findSeaBossKindByName(state.name);

  if (!kind) {
    logger?.warn('Sea boss is missing from the known kinds', {
      name: state.name,
      message: event.text,
    });
  }

  closeStaleBosses(context, event, state.name);

  const { row, created } = bosses.recordAppearance({
    messageId: event.messageId,
    kind: kind?.slug ?? state.name,
    hp: state.hp,
    appearedAt: event.occurredAt,
    statedSeconds:
      state.minutes === null ? null : state.minutes * SECONDS_PER_MINUTE,
  });

  if (!created) {
    logger?.debug('Sea boss already recorded', describeBoss(row));
  } else if (state.hp === null || state.minutes === null) {
    logger?.warn('Sea boss announcement without health or time', {
      ...describeBoss(row),
      message: event.text,
    });
  } else {
    logger?.info(
      `Sea boss appeared: ${state.name} HP ${state.hp}, ${state.minutes} min`,
      describeBoss(row),
    );
  }
};

const dispatch = (
  context: SeaBossContext,
  event: SeaBossEvent,
  state: Record<string, unknown>,
): void => {
  switch (event.messageType) {
    case BotsMessageType.SEA_MONSTER:
      recordAppearance(context, event, state as SeaBossAppearedState);
      return;
    case BotsMessageType.SEA_MONSTER_TOOK_HIT:
      recordSeaBossHit(context, event, state as SeaBossHitState);
      return;
    case BotsMessageType.SEA_MONSTER_DEFEATED: {
      const defeated = state as SeaBossDefeatedState;
      recordSeaBossEnd(
        context,
        event,
        defeated.name,
        DEFEATED_OUTCOME,
        defeated.top,
      );
      return;
    }
    case BotsMessageType.SEA_MONSTER_FLED: {
      const fled = state as SeaBossFledState;
      recordSeaBossEnd(context, event, fled.name, FLED_OUTCOME, NO_TOP);
      return;
    }
    default:
      return;
  }
};

// Keeps sea bosses from announcement to end in sea_bosses. A fight's hits
// wait in sea_boss_hits and become each player's sea_boss_hits_stats when it
// ends. Every step is keyed by message ID or checks the boss is still active,
// so a retried or replayed message changes nothing.
export const createSeaBossRecorder = (options: {
  db: AppDatabase;
  logger?: Logger;
}): SeaBossRecorder => {
  const context: SeaBossContext = {
    bosses: new SeaBossesRepository(options.db),
    logger: options.logger,
  };

  return {
    record(event: SeaBossEvent): void {
      if (!SEA_BOSS_MESSAGE_TYPES.has(event.messageType)) return;

      if (!event.state) {
        context.logger?.warn('Sea boss message not understood', {
          messageId: event.messageId,
          messageType: event.messageType,
          message: event.text,
        });
        return;
      }

      dispatch(context, event, event.state);
    },
  };
};
