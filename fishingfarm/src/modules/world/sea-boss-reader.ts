import type { ObservationsRepository } from '../../infra/db/index.js';
import { MILLISECONDS_PER_MINUTE } from '../../shared/constants/time.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { SEA_MONSTER_ENDED_TYPES } from './evidence.js';
import { toFact } from './observed-fact.js';
import type { Fact, SeaBoss } from './world.types.js';

// 'Гігантський Восьминіг АТАКУЄ! HP: 3000 | У вас 5 хвилин! Пишіть !атака ⚔️'
const SEA_BOSS_PATTERN = /^(.+?) АТАКУЄ! HP: (\d+)/u;
// The announcement says five minutes, but every boss in the logs from July to
// November 2026 fled 15 minutes after it, whatever its kind.
const SEA_BOSS_LIFETIME_MINUTES = 15;
const SEA_BOSS_LIFETIME_MS =
  SEA_BOSS_LIFETIME_MINUTES * MILLISECONDS_PER_MINUTE;

// One boss for the whole channel, so any player's report counts. A newer
// "beaten" or "fled" broadcast, or the end of its time, ends it.
export const readSeaBoss = (
  observations: ObservationsRepository,
  now: Date,
): Fact<SeaBoss> | null => {
  const row = observations.latest(undefined, [BotsMessageType.SEA_MONSTER]);

  if (!row) {
    return null;
  }

  const match = row.text.match(SEA_BOSS_PATTERN);
  const ended = observations.latest(undefined, SEA_MONSTER_ENDED_TYPES);
  const fleesAt = new Date(Date.parse(row.occurred_at) + SEA_BOSS_LIFETIME_MS);
  let endedAt: Date | null = null;

  if (ended && ended.occurred_at > row.occurred_at) {
    endedAt = new Date(ended.occurred_at);
  } else if (now >= fleesAt) {
    endedAt = fleesAt;
  }

  return toFact(row, {
    name: match?.[1] ?? row.text,
    hp: match ? Number(match[2]) : null,
    fleesAt,
    endedAt,
  });
};
