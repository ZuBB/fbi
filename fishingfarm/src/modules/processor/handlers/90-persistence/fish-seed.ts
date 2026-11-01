// TEMPORARY (fish seeding): delete with the fish-seeding drill.
import type { FishSeedRow } from '../../../../infra/db/index.js';
import type { AquariumFish } from '../../../../shared/protocol/fish.js';

export type FishSeedInput = {
  // In aquarium order; the first kind takes whatever the others leave.
  fish: readonly AquariumFish[];
  // The achievements tier threshold, `null` below the first tier.
  fishTotal: number | null;
  // Counts already recorded live, which the tier total includes.
  existing: ReadonlyMap<string, number>;
};

const NO_TIER = 'without a 🎣 tier';

const uniqueByName = (fish: readonly AquariumFish[]): AquariumFish[] => {
  const seen = new Set<string>();

  return fish.filter((kind): boolean => {
    if (seen.has(kind.name)) {
      return false;
    }

    seen.add(kind.name);
    return true;
  });
};

// Every kind but the first gets one catch, or its live count; the first gets
// the rest of the tier total, so a player's rows add up to the tier.
export const planFishSeed = ({
  fish,
  fishTotal,
  existing,
}: FishSeedInput): FishSeedRow[] => {
  const [first, ...others] = uniqueByName(fish);

  if (!first) {
    return [];
  }

  const otherRows = others.map(
    (kind): FishSeedRow => ({
      ...kind,
      count: Math.max(1, existing.get(kind.name) ?? 0),
    }),
  );
  const othersTotal = otherRows.reduce(
    (sum, row): number => sum + row.count,
    0,
  );
  const firstCount = Math.max(
    1,
    existing.get(first.name) ?? 0,
    (fishTotal ?? 0) - othersTotal,
  );

  return [{ ...first, count: firstCount }, ...otherRows];
};

export const fishSeedNotes = (at: string, fishTier: string | null): string =>
  `estimate, cutoff ${at} (досягнення ${fishTier ?? NO_TIER})`;
