import type { CurrentBuffRow } from '../../infra/db/schema.js';
import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';

const COOLDOWN_VALUE = 'cooldown';
const PERCENT_SCALE = 100;
const MINIMUM_FISHING_COOLDOWN_SECONDS = 60;
const MINIMUM_FISHING_COOLDOWN =
  MINIMUM_FISHING_COOLDOWN_SECONDS * MILLISECONDS_PER_SECOND;

export const calculateDynamicFishingCooldownMs = ({
  baseCooldownMs,
  buffs,
}: {
  baseCooldownMs: number;
  buffs: CurrentBuffRow[];
}): number => {
  const reductionPercent = buffs.reduce((total, buff): number => {
    const case1 = buff.buff_type !== COOLDOWN_VALUE;
    const case2 = buff.buff_value <= 0;
    const case3 = buff.buff_value >= PERCENT_SCALE;

    return case1 || case2 || case3 ? total : total + buff.buff_value;
  }, 0);

  const cooldownMs = baseCooldownMs * (1 - reductionPercent / PERCENT_SCALE);
  const roundedCooldownMs =
    Math.ceil(cooldownMs / MILLISECONDS_PER_SECOND) * MILLISECONDS_PER_SECOND;

  return Math.max(MINIMUM_FISHING_COOLDOWN, roundedCooldownMs);
};
