import { SECONDS_PER_MINUTE } from '../../constants/time.js';
import { BotsMessageType } from '../bots-message-type.js';
import { CommandDefinition } from './command-definition.js';
import { accepted, CommandOutcome, refused } from './command-outcome.js';

const DEFAULT_COMMAND_COOLDOWN_MINUTES = 5;
// Logs show the next hit lands 20 s after the previous one. Spells that
// reduce cooldowns can shorten this interval; that is ignored for now, and
// every attack waits the full 20 s after a hit.
const ATTACK_COOLDOWN_SECONDS = 20;

export enum SocialCommands {
  SCOUT = 'scout',
  RELOCATE = 'relocate',
  RAID = 'raid',
  ATTACK = 'attack',
}

export const commands: Record<SocialCommands, CommandDefinition> = {
  [SocialCommands.SCOUT]: {
    id: SocialCommands.SCOUT,
    text: 'розвідка',
    cooldownSeconds: DEFAULT_COMMAND_COOLDOWN_MINUTES * SECONDS_PER_MINUTE,
    replies: {
      [BotsMessageType.INTELLIGENCE_RESULT]: accepted(CommandOutcome.Scouted),
      [BotsMessageType.INTELLIGENCE_NOT_READY]: refused(
        CommandOutcome.ScoutNotReady,
      ),
    },
  },
  [SocialCommands.RELOCATE]: {
    id: SocialCommands.RELOCATE,
    text: 'пересунутись',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.REPOSITION]: accepted(CommandOutcome.Relocated),
      [BotsMessageType.NO_SCOUTED_POSITION]: refused(
        CommandOutcome.NoScoutedPosition,
      ),
      [BotsMessageType.ACTION_REQUIRES_SAILING]: refused(
        CommandOutcome.NotAtSea,
      ),
    },
  },
  // Summons the guild raid boss; the fight starts two minutes later. The game
  // announces it to the channel without an addressee. Two raids a day.
  [SocialCommands.RAID]: {
    id: SocialCommands.RAID,
    text: 'рейд',
    cooldownSeconds: 0,
    broadcastReply: true,
    replies: {
      [BotsMessageType.GUILD_RAID_SUMMONED]: accepted(
        CommandOutcome.RaidSummoned,
      ),
      [BotsMessageType.NOT_ENOUGH_MEMBERS_FOR_RAID]: refused(
        CommandOutcome.NotEnoughMembers,
      ),
    },
  },
  // Hits the raid boss once its fight has started, otherwise whichever sea
  // boss is up. A sea boss's killing blow gets no hit reply, only the
  // channel's "beaten" broadcast, so shared replies count too.
  [SocialCommands.ATTACK]: {
    id: SocialCommands.ATTACK,
    text: 'атака',
    cooldownSeconds: ATTACK_COOLDOWN_SECONDS,
    broadcastReply: true,
    replies: {
      [BotsMessageType.GUILD_RAID_BOSS_TOOK_HIT]: accepted(CommandOutcome.Hit),
      [BotsMessageType.GUILD_RAID_ATTACK_COOLDOWN]: refused(
        CommandOutcome.AttackNotReady,
      ),
      [BotsMessageType.SEA_MONSTER_TOOK_HIT]: accepted(CommandOutcome.Hit),
      [BotsMessageType.SEA_MONSTER_DEFEATED]: accepted(
        CommandOutcome.BossDefeated,
      ),
      [BotsMessageType.SEA_MONSTER_ATTACK_COOLDOWN]: refused(
        CommandOutcome.AttackNotReady,
      ),
      [BotsMessageType.SEA_MONSTER_ABSENT]: refused(CommandOutcome.NoBoss),
    },
  },
};
