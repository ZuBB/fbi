import type { ObservationsRepository } from '../../infra/db/index.js';
import { MILLISECONDS_PER_MINUTE } from '../../shared/constants/time.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { SEA_MONSTER_ENDED_TYPES } from './evidence.js';
import { toFact } from './observed-fact.js';
import type { Fact, SeaBoss } from './world.types.js';

// 'Гігантський Восьминіг АТАКУЄ! HP: 3000 | У вас 5 хвилин! Пишіть !атака ⚔️'
const SEA_BOSS_PATTERN = /^(.+?) АТАКУЄ! HP: (\d+)/u;
// '… | У вас 15 хвилин! …'
const STATED_LIFETIME_PATTERN = /У вас (\d+) хвилин/u;
// Until November 2026 the announcement said five minutes, yet every boss in
// the logs fled 15 minutes after it, whatever its kind. Since 2026-11-07 it
// says 15. The longer of the two counts.
const MIN_LIFETIME_MINUTES = 15;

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
  const lifetimeMinutes = Math.max(
    Number(row.text.match(STATED_LIFETIME_PATTERN)?.[1] ?? 0),
    MIN_LIFETIME_MINUTES,
  );
  const fleesAt = new Date(
    Date.parse(row.occurred_at) + lifetimeMinutes * MILLISECONDS_PER_MINUTE,
  );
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
