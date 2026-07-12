import { CommandDefinition } from './command-definition.js'

export enum SocialCommands {
  SCOUT = 'scout',
  RELOCATE = 'relocate',
}

export const commands: Record<SocialCommands, CommandDefinition> = {
  [SocialCommands.SCOUT]: {
    id: SocialCommands.SCOUT,
    text: 'розвідка',
    cooldownSeconds: 5 * 60
  },
  [SocialCommands.RELOCATE]: {
    id: SocialCommands.RELOCATE,
    text: 'пересунутись',
    cooldownSeconds: 0,
  },
};
