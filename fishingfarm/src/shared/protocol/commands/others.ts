import { CommandDefinition } from './command-definition.js'

export enum OthersCommands {
  WEATHER = 'weather',
}

export const commands: Record<OthersCommands, CommandDefinition> = {
  [OthersCommands.WEATHER]: {
    id: OthersCommands.WEATHER,
    text: '!погода',
    cooldownSeconds: 0
  },
};
