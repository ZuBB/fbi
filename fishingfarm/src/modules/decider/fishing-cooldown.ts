import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import type { CurrentBuffRow } from '../../infra/db/schema.js';

const COOLDOWN_VALUE = 'cooldown';
const PERCENT_SCALE = 100;
const MINIMUM_FISHING_COOLDOWN_SECONDS = 60;

export const calculateDynamicFishingCooldownMs = ({
  baseCooldownMs,
  buffs,
}: {
  baseCooldownMs: number;
  buffs: CurrentBuffRow[];
}): number => {
  let cooldownMs = baseCooldownMs;
  for (const buff of buffs) {
    if (buff.buff_type !== COOLDOWN_VALUE || buff.buff_value <= 0 || buff.buff_value >= PERCENT_SCALE) continue;
    cooldownMs *= 1 - buff.buff_value / PERCENT_SCALE;
  }
  const roundedCooldownMs = Math.ceil(cooldownMs / MILLISECONDS_PER_SECOND) * MILLISECONDS_PER_SECOND;
  return Math.max(
    MINIMUM_FISHING_COOLDOWN_SECONDS * MILLISECONDS_PER_SECOND,
    roundedCooldownMs,
  );
};
