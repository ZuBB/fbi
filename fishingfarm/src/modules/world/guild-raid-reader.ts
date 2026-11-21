import type { ObservationsRepository } from '../../infra/db/index.js';
import type { ObservationRow } from '../../infra/db/schema.js';
import { MILLISECONDS_PER_MINUTE } from '../../shared/constants/time.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { toFact } from './observed-fact.js';
import type { Fact, GuildRaid } from './world.types.js';

// 'Гільдія ⚔️ РибоАгроРейх починає рейд на 🗿 Морський Голем (тір 1)! Бій через
// 2 хвилин. Учасники: gazdazubb, papagelu, ...'
const SUMMONED_PATTERN = /починає рейд на (.+?)! Бій через (\d+) хвилин/u;
// 'РЕЙД ПОЧАВСЯ! 🗿 Морський Голем (тір 1) | HP: 15000 | Гільдія: ...'
const STARTED_PATTERN = /^РЕЙД ПОЧАВСЯ! (.+?) \| HP: (\d+)/u;
// The one raid in the logs (2026-10-31) was won in 12½ minutes, so nobody knows
// how long a raid boss stays. Assume it vanishes after 15 minutes, as sea
// bosses do; a broadcast for that, once seen, should end it here instead.
const FIGHT_MINUTES = 15;
const FIGHT_MS = FIGHT_MINUTES * MILLISECONDS_PER_MINUTE;

const timeOf = (row: ObservationRow): Date => new Date(row.occurred_at);

const newerOrSame = (
  row: ObservationRow | null,
  than: ObservationRow,
): ObservationRow | null =>
  row && row.occurred_at >= than.occurred_at ? row : null;

// The summons names the wait; without it, the start is the only clue.
const startOf = (
  summons: RegExpMatchArray | null,
  base: ObservationRow,
  started: ObservationRow | null,
): Date => {
  if (started) {
    return timeOf(started);
  }

  const waitMinutes = Number(summons?.[2] ?? 0);

  return new Date(
    timeOf(base).getTime() + waitMinutes * MILLISECONDS_PER_MINUTE,
  );
};

// Won, or past the assumed end of the fight; null while it can still be fought.
const endOf = (
  won: ObservationRow | null,
  startsAt: Date,
  now: Date,
): Date | null => {
  const fightEndsAt = new Date(startsAt.getTime() + FIGHT_MS);

  if (won) {
    return timeOf(won);
  }

  return now >= fightEndsAt ? fightEndsAt : null;
};

// The start names the boss and its health; the summons only the boss.
const describeBoss = (
  base: ObservationRow,
  summoned: ObservationRow | null,
  started: ObservationRow | null,
): Pick<GuildRaid, 'boss' | 'hp'> => {
  const summons = summoned?.text.match(SUMMONED_PATTERN) ?? null;
  const start = started?.text.match(STARTED_PATTERN) ?? null;

  return {
    boss: start?.[1] ?? summons?.[1] ?? base.text,
    hp: start ? Number(start[2]) : null,
  };
};

// When the player helped win the latest raid: the time of the win, or null.
// The win names nobody, so a hit in the fight's length before it counts as
// taking part. In the logs some raid wins came with 170-490 XP the chat never
// named and others with none, so each one asks the profile again.
export const readGuildRaidWinTakenPart = (
  observations: ObservationsRepository,
  playerId: string,
): Date | null => {
  const won = observations.latest(undefined, [BotsMessageType.GUILD_RAID_WON]);
  const hit = observations.latest(playerId, [
    BotsMessageType.GUILD_RAID_BOSS_TOOK_HIT,
  ]);

  if (!won || !hit) {
    return null;
  }

  const wonAt = timeOf(won).getTime();
  const hitAt = timeOf(hit).getTime();

  return hitAt <= wonAt && hitAt >= wonAt - FIGHT_MS ? new Date(wonAt) : null;
};

// One raid at a time for the whole guild, so any player's report counts. A
// start seen without its summons, say across a restart, stands for both.
export const readGuildRaid = (
  observations: ObservationsRepository,
  now: Date,
): Fact<GuildRaid> | null => {
  const summoned = observations.latest(undefined, [
    BotsMessageType.GUILD_RAID_SUMMONED,
  ]);
  const base =
    summoned ??
    observations.latest(undefined, [BotsMessageType.GUILD_RAID_STARTED]);

  if (!base) {
    return null;
  }

  const started = newerOrSame(
    observations.latest(undefined, [BotsMessageType.GUILD_RAID_STARTED]),
    base,
  );
  const won = newerOrSame(
    observations.latest(undefined, [BotsMessageType.GUILD_RAID_WON]),
    started ?? base,
  );
  const startsAt = startOf(
    summoned?.text.match(SUMMONED_PATTERN) ?? null,
    base,
    started,
  );

  return toFact(base, {
    ...describeBoss(base, summoned, started),
    startsAt,
    started: started !== null,
    won: won !== null,
    endedAt: endOf(won, startsAt, now),
  });
};
