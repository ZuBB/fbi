import { CommandDefinition } from './command-definition.js';

export enum OthersCommands {
  WEATHER = 'weather',
  GUIDE = 'guide',
}

export const commands: Record<OthersCommands, CommandDefinition> = {
  [OthersCommands.WEATHER]: {
    id: OthersCommands.WEATHER,
    text: '!погода',
    cooldownSeconds: 0,
  },
  [OthersCommands.GUIDE]: {
    id: OthersCommands.GUIDE,
    text: 'гайд',
    cooldownSeconds: 0,
  },
};
