import { SECONDS_PER_MINUTE } from '../../constants/time.js';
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
  Sell = 'sell',
  Stop = 'stop',
}

// The sickle and the shovel rest this long after the player returns, however
// long the trip was.
const TOOL_COOLDOWN_MINUTES = 5;
const TOOL_COOLDOWN_SECONDS = TOOL_COOLDOWN_MINUTES * SECONDS_PER_MINUTE;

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
    cooldownSeconds: TOOL_COOLDOWN_SECONDS,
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
  // Takes an optional duration in minutes: 'копати 120'.
  [ResourcesCommands.Dig]: {
    id: ResourcesCommands.Dig,
    text: 'копати',
    cooldownSeconds: TOOL_COOLDOWN_SECONDS,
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
  // Takes the item, possibly several words, and a quantity or 'все':
  // 'продати коралова ягода 3'. It works away from the shore too.
  [ResourcesCommands.Sell]: {
    id: ResourcesCommands.Sell,
    text: 'продати',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.GOODS_SOLD]: accepted(CommandOutcome.Sold),
      [BotsMessageType.GOODS_UNKNOWN]: refused(CommandOutcome.UnknownGoods),
      [BotsMessageType.GOODS_NOT_OWNED]: refused(CommandOutcome.NotOwned),
      [BotsMessageType.GOODS_NOT_ENOUGH]: refused(CommandOutcome.NotEnough),
    },
  },
  // Brings the player back from the mine or the meadow early, with half of
  // what the trip has found so far.
  [ResourcesCommands.Stop]: {
    id: ResourcesCommands.Stop,
    text: 'стоп',
    cooldownSeconds: 0,
    body: true,
    replies: {
      [BotsMessageType.MINING_RETURNED]: accepted(CommandOutcome.Arrived),
      [BotsMessageType.GATHERING_RETURNED]: accepted(CommandOutcome.Arrived),
    },
  },
};
