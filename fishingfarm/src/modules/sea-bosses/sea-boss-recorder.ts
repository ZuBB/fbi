import { SeaBossesRepository, type AppDatabase } from '../../infra/db/index.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import {
  findSeaBossKindByName,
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
import { recordSeaBossEnd, toDefeatedEnd, toFledEnd } from './sea-boss-end.js';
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

// A boss still marked active when a later one appears never had its end seen.
const closeStaleBosses = (
  context: SeaBossContext,
  event: SeaBossEvent,
  name: string,
): void => {
  for (const stale of context.bosses.listActiveBefore(event.occurredAt)) {
    context.bosses.markUnknown(stale.id, context.now().toISOString());
    context.logger?.warn('Sea boss replaced before its end was seen', {
      ...describeBoss(stale),
      replacedBy: name,
      replacedAt: event.occurredAt,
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
    name: state.name,
    marker: kind?.marker ?? null,
    announcedHp: state.hp,
    announcedMinutes: state.minutes,
    appearedAt: event.occurredAt,
    createdAt: context.now().toISOString(),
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
      recordSeaBossEnd(context, event, defeated.name, toDefeatedEnd(defeated));
      return;
    }
    case BotsMessageType.SEA_MONSTER_FLED: {
      const fled = state as SeaBossFledState;
      recordSeaBossEnd(context, event, fled.name, toFledEnd(fled));
      return;
    }
    default:
      return;
  }
};

// Keeps sea bosses from announcement to end in sea_bosses and their hits in
// sea_boss_hits. Every step is idempotent by message ID, so a retried or
// replayed message changes nothing.
export const createSeaBossRecorder = (options: {
  db: AppDatabase;
  findOwnPlayer: (addressee: string | null) => string | null;
  logger?: Logger;
  now: () => Date;
}): SeaBossRecorder => {
  const context: SeaBossContext = {
    bosses: new SeaBossesRepository(options.db),
    findOwnPlayer: options.findOwnPlayer,
    logger: options.logger,
    now: options.now,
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
