import { SECONDS_PER_MINUTE } from '../../constants/time.js';
import { BotsMessageType } from '../bots-message-type.js';
import {
  CommandDefinition,
  type CommandExample,
} from './command-definition.js';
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

export type TripExample = CommandExample & {
  // How long the game sends the player away for.
  minutes: number;
};

// The mine and the meadow take the same trip lengths.
// oxlint-disable no-magic-numbers -- each example states the game's answer
export const TRIP_EXAMPLES: TripExample[] = [
  { args: [], minutes: 5, note: 'no length: the default' },
  { args: ['погода'], minutes: 5, note: 'not a number: the default' },
  { args: ['2'], minutes: 5, note: 'below the shortest: the default' },
  { args: ['5'], minutes: 5, note: 'the shortest' },
  { args: ['10'], minutes: 10, note: 'a multiple of 5' },
  { args: ['13'], minutes: 5, note: 'not a multiple of 5: the default' },
  { args: ['120'], minutes: 120, note: 'the longest' },
  { args: ['210'], minutes: 120, note: 'beyond the longest: the longest' },
];
// oxlint-enable no-magic-numbers

// The sickle and the shovel rest this long after the player returns, however
// long the trip was.
const TOOL_COOLDOWN_MINUTES = 5;
const TOOL_COOLDOWN_SECONDS = TOOL_COOLDOWN_MINUTES * SECONDS_PER_MINUTE;

const ACTIVITY_REFUSALS: CommandReplies = {
  [BotsMessageType.ACTION_REQUIRES_SHORE]: refused(CommandOutcome.NotAtShore),
  [BotsMessageType.STILL_BUSY_WITH_MINING]: refused(CommandOutcome.InMine),
  [BotsMessageType.STILL_BUSY_WITH_GATHERING]: refused(CommandOutcome.InMeadow),
  [BotsMessageType.FISHING_MUTE_PENALTY]: refused(CommandOutcome.Muted),
};

export const commands: Record<ResourcesCommands, CommandDefinition> = {
  [ResourcesCommands.Gather]: {
    id: ResourcesCommands.Gather,
    text: 'збирати',
    cooldownSeconds: TOOL_COOLDOWN_SECONDS,
    body: true,
    examples: TRIP_EXAMPLES,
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
    cooldownSeconds: TOOL_COOLDOWN_SECONDS,
    body: true,
    examples: TRIP_EXAMPLES,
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
