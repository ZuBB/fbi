import type { CurrentBuffRow } from '../../infra/db/schema.js';
import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import { commands } from '../../shared/protocol/commands/commands.js';
import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import {
  UNKNOWN_POSITION,
  WATER_POSITION,
  type PlayerWaterPosition,
} from '../../shared/protocol/player-water-position.js';

const DEFAULT_FISHING_COOLDOWN =
  commands[FishingCommands.FISHING].cooldownSeconds;
const COOLDOWN_VALUE = 'cooldown';
const MINIMUM_FISHING_COOLDOWN = 60;
const PERCENTAGE_BASE = 100;
const BOAT_VALUE = 'boat';

const applyBuffPercentage = (total: number, modifier: number): number =>
  total * modifier;

export const calculateDynamicFishingCooldownMs = (
  buffs: Pick<CurrentBuffRow, 'buff_source' | 'buff_type' | 'buff_value'>[],
  position: PlayerWaterPosition = UNKNOWN_POSITION,
): number => {
  const rawCooldownSeconds = buffs
    .filter((buff) => buff.buff_type === COOLDOWN_VALUE)
    .filter(
      (buff) =>
        position === WATER_POSITION ||
        (buff.buff_source !== BOAT_VALUE &&
          !buff.buff_source.startsWith(`${BOAT_VALUE}:`)),
    )
    .filter((buff) => buff.buff_value > 0)
    .map((buff) => (PERCENTAGE_BASE - buff.buff_value) / PERCENTAGE_BASE)
    .reduce(applyBuffPercentage, DEFAULT_FISHING_COOLDOWN);

  const roundedCooldownSeconds = Math.ceil(rawCooldownSeconds);
  const safeCooldownSeconds = Math.max(
    MINIMUM_FISHING_COOLDOWN,
    roundedCooldownSeconds,
  );
  return safeCooldownSeconds * MILLISECONDS_PER_SECOND;
};
