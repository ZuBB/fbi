import type { CurrentBuffRow } from '../../infra/db/schema.js';

export const calculateDynamicFishingCooldownMs = ({
  baseCooldownMs,
  buffs,
}: {
  baseCooldownMs: number;
  buffs: CurrentBuffRow[];
}): number => {
  let cooldownMs = baseCooldownMs;
  for (const buff of buffs) {
    if (buff.buff_type !== 'cooldown' || buff.buff_value <= 0 || buff.buff_value >= 100) continue;
    cooldownMs *= 1 - buff.buff_value / 100;
  }
  return Math.ceil(cooldownMs / 1000) * 1000;
};
