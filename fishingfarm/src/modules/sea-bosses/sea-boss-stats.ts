import type { SeaBossPlayerStats } from '../../infra/db/index.js';
import type { SeaBossAttacker } from '../../shared/protocol/sea-boss.js';
import { normalizeLogin } from '../../shared/utils/twitch-login.js';

export type SeaBossHit = { player: string; damage: number };

// What the top of a victory says against the hits seen: each listed player
// whose hits add up to less than the game counted.
export type TopShortfall = {
  player: string;
  counted: number;
  seen: number;
};

// One decimal is enough for an average of whole hits.
const AVERAGE_SCALE = 10;

const totalsByPlayer = (hits: SeaBossHit[]): Map<string, number> => {
  const totals = new Map<string, number>();

  for (const hit of hits) {
    totals.set(hit.player, (totals.get(hit.player) ?? 0) + hit.damage);
  }

  return totals;
};

// Every listed player whose seen damage differs from the game's count, more
// or less.
export const compareWithTop = (
  hits: SeaBossHit[],
  top: SeaBossAttacker[],
): TopShortfall[] => {
  const totals = totalsByPlayer(hits);

  return top
    .map((attacker) => {
      const player = normalizeLogin(attacker.login);

      return {
        player,
        counted: attacker.damage,
        seen: totals.get(player) ?? 0,
      };
    })
    .filter((entry) => entry.counted !== entry.seen);
};

// The killing hit gets no hit reply, only the victory. When exactly one
// listed player is short, the difference is that hit.
export const findKillingBlow = (
  differences: TopShortfall[],
): SeaBossHit | null => {
  const [only] = differences;

  if (differences.length !== 1 || !only || only.counted < only.seen) {
    return null;
  }

  return { player: only.player, damage: only.counted - only.seen };
};

// Each player's hits on one boss, the hardest hitter first.
export const summarizeHits = (hits: SeaBossHit[]): SeaBossPlayerStats[] => {
  const byPlayer = new Map<string, number[]>();

  for (const hit of hits) {
    byPlayer.set(hit.player, [...(byPlayer.get(hit.player) ?? []), hit.damage]);
  }

  return [...byPlayer.entries()]
    .map(([player, damages]) => {
      const totalDamage = damages.reduce((total, damage) => total + damage, 0);

      return {
        player,
        totalHits: damages.length,
        totalDamage,
        avgDamage:
          Math.round((totalDamage / damages.length) * AVERAGE_SCALE) /
          AVERAGE_SCALE,
        minDamage: Math.min(...damages),
        maxDamage: Math.max(...damages),
      };
    })
    .toSorted(
      (a, b) =>
        b.totalDamage - a.totalDamage || a.player.localeCompare(b.player),
    );
};
