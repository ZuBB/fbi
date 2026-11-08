import type { ObservationsRepository } from '../../infra/db/index.js';
import { MILLISECONDS_PER_MINUTE } from '../../shared/constants/time.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { SEA_MONSTER_ENDED_TYPES } from './evidence.js';
import { toFact } from './observed-fact.js';
import type { Fact, SeaBoss } from './world.types.js';

// 'Морський Змій АТАКУЄ! HP: 17500 | У вас 15 хвилин! Пишіть !атака ⚔️'
const SEA_BOSS_PATTERN = /^(.+?) АТАКУЄ! HP: (\d+)/u;
const STATED_LIFETIME_PATTERN = /У вас (\d+) хвилин/u;
// Only for an announcement that states no time. Every boss in the logs fled
// 15 minutes after it appeared.
const DEFAULT_LIFETIME_MINUTES = 15;

// One boss for the whole channel, so any player's report counts. A newer
// "beaten" or "fled" broadcast, the game telling any player there is no boss,
// or the end of the time its announcement states, ends it.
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
  const lifetimeMinutes = Number(
    row.text.match(STATED_LIFETIME_PATTERN)?.[1] ?? DEFAULT_LIFETIME_MINUTES,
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
