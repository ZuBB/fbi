import { BotsMessageType } from '../bots-message-type.js';
import { CommandDefinition } from './command-definition.js';
import {
  accepted,
  CommandOutcome,
  refused,
  type CommandReplies,
} from './command-outcome.js';

export enum ResourcesCommands {
  Gather = 'gather',
  Dig = 'dig',
  Market = 'market',
  Inventory = 'inventory',
}

const ACTIVITY_REFUSALS: CommandReplies = {
  [BotsMessageType.ACTION_REQUIRES_SHORE]: refused(CommandOutcome.NotAtShore),
  [BotsMessageType.STILL_BUSY_WITH_MINING]: refused(CommandOutcome.InMine),
  [BotsMessageType.STILL_BUSY_WITH_GATHERING]: refused(CommandOutcome.InMeadow),
  [BotsMessageType.FISHING_SADNESS]: refused(CommandOutcome.Muted),
};

export const commands: Record<ResourcesCommands, CommandDefinition> = {
  // Without a duration the game sends the player away for five minutes.
  [ResourcesCommands.Gather]: {
    id: ResourcesCommands.Gather,
    text: 'збирати',
    cooldownSeconds: 0,
    body: true,
    replies: {
      [BotsMessageType.GATHERING_STARTED]: accepted(CommandOutcome.Started),
      [BotsMessageType.ALREADY_GATHERING]: refused(CommandOutcome.AlreadyBusy),
      [BotsMessageType.GATHERING_NOT_READY]: refused(
        CommandOutcome.ToolNotReady,
      ),
      ...ACTIVITY_REFUSALS,
    },
  },
  [ResourcesCommands.Dig]: {
    id: ResourcesCommands.Dig,
    text: 'копати',
    cooldownSeconds: 0,
    body: true,
    replies: {
      [BotsMessageType.MINING_STARTED]: accepted(CommandOutcome.Started),
      [BotsMessageType.ALREADY_MINING]: refused(CommandOutcome.AlreadyBusy),
      [BotsMessageType.MINING_NOT_READY]: refused(CommandOutcome.ToolNotReady),
      ...ACTIVITY_REFUSALS,
    },
  },
  [ResourcesCommands.Market]: {
    id: ResourcesCommands.Market,
    text: 'базар',
    cooldownSeconds: 0,
  },
  [ResourcesCommands.Inventory]: {
    id: ResourcesCommands.Inventory,
    text: 'інв',
    aliases: ['інвентар'],
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.INVENTORY]: accepted(CommandOutcome.Answered),
    },
  },
};
