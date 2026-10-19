import { BotsMessageType } from '../bots-message-type.js';
import { CommandDefinition } from './command-definition.js';
import { accepted, CommandOutcome } from './command-outcome.js';

export enum OthersCommands {
  WEATHER = 'weather',
  GUIDE = 'guide',
  // Text typed in the overlay that matches no registered command.
  MANUAL = 'manual',
}

export const commands: Record<OthersCommands, CommandDefinition> = {
  [OthersCommands.WEATHER]: {
    id: OthersCommands.WEATHER,
    text: '!погода',
    cooldownSeconds: 0,
    broadcastReply: true,
    replies: {
      [BotsMessageType.WEATHER]: accepted(CommandOutcome.Answered),
    },
  },
  [OthersCommands.GUIDE]: {
    id: OthersCommands.GUIDE,
    text: 'гайд',
    cooldownSeconds: 0,
  },
  [OthersCommands.MANUAL]: {
    id: OthersCommands.MANUAL,
    text: '',
    cooldownSeconds: 0,
  },
};
