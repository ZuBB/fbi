import type {
  BuffsRepository,
  ObservationsRepository,
} from '../../infra/db/index.js';
import type { ObservationRow } from '../../infra/db/schema.js';
import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import type { Commands } from '../../shared/protocol/commands/commands.js';
import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import {
  commands as resourcesCommands,
  ResourcesCommands,
} from '../../shared/protocol/commands/resources.js';
import {
  commands as socialCommands,
  SocialCommands,
} from '../../shared/protocol/commands/social.js';
import type { PlayerWaterPosition } from '../../shared/protocol/player-water-position.js';
import {
  parseAttackCooldownMs,
  parseWaitMs,
} from '../../shared/utils/game-durations.js';
import {
  ATTACK_COOLDOWN_TYPES,
  ATTACK_HIT_TYPES,
  FISHING_COOLDOWN_TYPES,
} from './evidence.js';
import { calculateDynamicFishingCooldownMs } from './fishing-cooldown.js';
import { isRecord, parseMeaning } from './observed-fact.js';
import type { Cooldowns } from './world.types.js';

const NEXT_ALLOWED_AT_KEY = 'nextAllowedAt';
const READY = new Date(0);
const SCOUT_COOLDOWN_MS =
  socialCommands[SocialCommands.SCOUT].cooldownSeconds *
  MILLISECONDS_PER_SECOND;
const GATHER_COOLDOWN_MS =
  resourcesCommands[ResourcesCommands.Gather].cooldownSeconds *
  MILLISECONDS_PER_SECOND;
const DIG_COOLDOWN_MS =
  resourcesCommands[ResourcesCommands.Dig].cooldownSeconds *
  MILLISECONDS_PER_SECOND;
const ATTACK_COOLDOWN_MS =
  socialCommands[SocialCommands.ATTACK].cooldownSeconds *
  MILLISECONDS_PER_SECOND;

const waitedUntil = (row: ObservationRow): Date => {
  const waitMs = parseWaitMs(row.text) ?? 0;

  return new Date(Date.parse(row.occurred_at) + waitMs);
};

const readFishing = (
  observations: ObservationsRepository,
  buffs: BuffsRepository,
  playerId: string,
  position: PlayerWaterPosition,
  now: Date,
): Date => {
  const row = observations.latest(playerId, [
    ...FISHING_COOLDOWN_TYPES,
    BotsMessageType.ROD_NOT_READY,
  ]);

  if (!row) {
    return READY;
  }

  // The rod's own "wait N" answer is exact; otherwise estimate from buffs.
  if (row.type === BotsMessageType.ROD_NOT_READY) {
    return waitedUntil(row);
  }

  // The game fixes the cooldown at the catch; buffs begun since wait a round.
  const cooldownMs = calculateDynamicFishingCooldownMs(
    buffs.findAllCurrentStartedBy(playerId, new Date(row.occurred_at), now),
    position,
  );

  return new Date(Date.parse(row.occurred_at) + cooldownMs);
};

const readScout = (
  observations: ObservationsRepository,
  playerId: string,
): Date => {
  const row = observations.latest(playerId, [
    BotsMessageType.INTELLIGENCE_RESULT,
    BotsMessageType.INTELLIGENCE_NOT_READY,
  ]);

  if (!row) {
    return READY;
  }

  if (row.type === BotsMessageType.INTELLIGENCE_RESULT) {
    return new Date(Date.parse(row.occurred_at) + SCOUT_COOLDOWN_MS);
  }

  const meaning = parseMeaning(row);
  const nextAllowedAt = isRecord(meaning)
    ? meaning[NEXT_ALLOWED_AT_KEY]
    : undefined;

  return typeof nextAllowedAt === 'string'
    ? new Date(nextAllowedAt)
    : waitedUntil(row);
};

// The tool's own "wait N" answer is exact; otherwise it rests from the return.
const readTool = (
  observations: ObservationsRepository,
  playerId: string,
  tool: {
    returned: BotsMessageType;
    notReady: BotsMessageType;
    cooldownMs: number;
  },
): Date => {
  const row = observations.latest(playerId, [tool.returned, tool.notReady]);

  if (!row) {
    return READY;
  }

  return row.type === tool.notReady
    ? waitedUntil(row)
    : new Date(Date.parse(row.occurred_at) + tool.cooldownMs);
};

// A hit on the raid boss or a sea boss rests the harpoon for 20 s. The game's
// refusal says what is left: 'кулдаун! Зачекай 10с.' in a raid,
// 'кулдаун атаки! 10с ⏳' at a sea boss.
const readAttack = (
  observations: ObservationsRepository,
  playerId: string,
): Date => {
  const row = observations.latest(playerId, ATTACK_COOLDOWN_TYPES);

  if (!row) {
    return READY;
  }

  const restMs =
    row.type !== null && ATTACK_HIT_TYPES.has(row.type)
      ? ATTACK_COOLDOWN_MS
      : (parseAttackCooldownMs(row.text) ?? parseWaitMs(row.text) ?? 0);

  return new Date(Date.parse(row.occurred_at) + restMs);
};

export const readCooldowns = (options: {
  buffs: BuffsRepository;
  now: Date;
  observations: ObservationsRepository;
  playerId: string;
  position: PlayerWaterPosition;
}): Cooldowns => {
  const { buffs, now, observations, playerId, position } = options;
  const values = {
    fishing: readFishing(observations, buffs, playerId, position, now),
    scout: readScout(observations, playerId),
    gather: readTool(observations, playerId, {
      returned: BotsMessageType.GATHERING_RETURNED,
      notReady: BotsMessageType.GATHERING_NOT_READY,
      cooldownMs: GATHER_COOLDOWN_MS,
    }),
    dig: readTool(observations, playerId, {
      returned: BotsMessageType.MINING_RETURNED,
      notReady: BotsMessageType.MINING_NOT_READY,
      cooldownMs: DIG_COOLDOWN_MS,
    }),
    attack: readAttack(observations, playerId),
  };
  const byCommand = new Map<Commands, Date>([
    [FishingCommands.FISHING, values.fishing],
    [SocialCommands.SCOUT, values.scout],
    [ResourcesCommands.Gather, values.gather],
    [ResourcesCommands.Dig, values.dig],
    [SocialCommands.ATTACK, values.attack],
  ]);

  return {
    ...values,
    of: (command: Commands): Date => byCommand.get(command) ?? READY,
  };
};
