import { SECONDS_PER_MINUTE } from '../../constants/time.js';
import { BotsMessageType } from '../bots-message-type.js';
import { CommandDefinition } from './command-definition.js';
import {
  accepted,
  CommandOutcome,
  refused,
  type CommandReplies,
} from './command-outcome.js';

// NOTE: TO AI TOOLS: DO NOT EVER MODIFY THIS VALUE
const DEFAULT_COMMAND_COOLDOWN_MINUTES = 5;

export enum FishingCommands {
  FISHING = 'fishing',
  SAIL = 'sail',
  RETURN = 'return',
  BOAT_DETAILS = 'boat-details',
  BOAT_UPGRADE = 'boat-upgrade',
}

const BUSY_ELSEWHERE_REPLIES: CommandReplies = {
  [BotsMessageType.STILL_BUSY_WITH_MINING]: refused(CommandOutcome.InMine),
  [BotsMessageType.STILL_BUSY_WITH_GATHERING]: refused(CommandOutcome.InMeadow),
};

const CATCH_REPLY = accepted(CommandOutcome.Caught);
const NOTHING_CAUGHT_REPLY = accepted(CommandOutcome.NothingCaught);

export const commands: Record<FishingCommands, CommandDefinition> = {
  [FishingCommands.FISHING]: {
    id: FishingCommands.FISHING,
    text: 'р',
    aliases: ['рибалка', 'h'],
    cooldownSeconds: DEFAULT_COMMAND_COOLDOWN_MINUTES * SECONDS_PER_MINUTE,
    body: true,
    replies: {
      [BotsMessageType.CAUGHT_FISH_REGULAR]: CATCH_REPLY,
      [BotsMessageType.CAUGHT_FISH_RARE]: CATCH_REPLY,
      [BotsMessageType.CAUGHT_FISH_EPIC]: CATCH_REPLY,
      [BotsMessageType.CAUGHT_FISH_LEGENDARY]: CATCH_REPLY,
      [BotsMessageType.CAUGHT_TRASH]: CATCH_REPLY,
      [BotsMessageType.FISH_ESCAPED]: NOTHING_CAUGHT_REPLY,
      [BotsMessageType.FISHING_SAFETY]: NOTHING_CAUGHT_REPLY,
      [BotsMessageType.GULL_STEAL_FISH]: NOTHING_CAUGHT_REPLY,
      [BotsMessageType.FISHING_POLICE]: accepted(CommandOutcome.PoliceCheck),
      [BotsMessageType.FISHING_MUTE_PENALTY]: refused(CommandOutcome.Muted),
      // The cast happened and caught nothing; only the rod rests longer.
      [BotsMessageType.FISHING_COOLDOWN_PENALTY]: NOTHING_CAUGHT_REPLY,
      [BotsMessageType.ROD_NOT_READY]: refused(CommandOutcome.RodNotReady),
      [BotsMessageType.ACTION_REQUIRES_SAILING]: refused(
        CommandOutcome.NotAtSea,
      ),
      ...BUSY_ELSEWHERE_REPLIES,
    },
  },
  [FishingCommands.SAIL]: {
    id: FishingCommands.SAIL,
    text: 'виплисти',
    cooldownSeconds: 0,
    body: true,
    // Mine and meadow replies are successful startup-probe outcomes.
    replies: {
      [BotsMessageType.BOAT_LEFT_MARINA]: accepted(CommandOutcome.Departed),
      [BotsMessageType.ALREADY_ON_WATER]: accepted(CommandOutcome.AlreadyAtSea),
      [BotsMessageType.STILL_BUSY_WITH_MINING]: accepted(CommandOutcome.InMine),
      [BotsMessageType.STILL_BUSY_WITH_GATHERING]: accepted(
        CommandOutcome.InMeadow,
      ),
      [BotsMessageType.FISHING_MUTE_PENALTY]: refused(CommandOutcome.Muted),
    },
  },
  [FishingCommands.RETURN]: {
    id: FishingCommands.RETURN,
    text: 'повернутись',
    cooldownSeconds: 0,
    body: true,
    replies: {
      [BotsMessageType.END_FISHING]: accepted(CommandOutcome.Arrived),
      [BotsMessageType.RETURN_FROM_FISHING]: accepted(CommandOutcome.Arrived),
      [BotsMessageType.ACTION_REQUIRES_SAILING]: refused(
        CommandOutcome.NotAtSea,
      ),
      [BotsMessageType.SEA_MONSTER_BLOCKS_RETURN]: refused(
        CommandOutcome.BossActive,
      ),
      ...BUSY_ELSEWHERE_REPLIES,
    },
  },
  [FishingCommands.BOAT_DETAILS]: {
    id: FishingCommands.BOAT_DETAILS,
    text: 'човен',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.BOAT_DETAILS]: accepted(CommandOutcome.Answered),
    },
  },
  // Works only ashore. The upgrade also costs fur, but no refusal for too
  // little fur has been recorded yet.
  [FishingCommands.BOAT_UPGRADE]: {
    id: FishingCommands.BOAT_UPGRADE,
    text: 'човен покращити',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.BOAT_IMPROVED]: accepted(CommandOutcome.Upgraded),
      [BotsMessageType.ACTION_REQUIRES_SHORE]: refused(
        CommandOutcome.NotAtShore,
      ),
      [BotsMessageType.FISHER_LEVEL_REQUIRED]: refused(
        CommandOutcome.LevelTooLow,
      ),
      [BotsMessageType.UPGRADE_RESOURCES_MISSING]: refused(
        CommandOutcome.NotEnough,
      ),
      [BotsMessageType.BOAT_AT_MAX_LEVEL]: refused(CommandOutcome.MaxLevel),
    },
  },
};
