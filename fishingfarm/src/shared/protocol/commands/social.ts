import { CommandDefinition } from './command-definition.js'

export enum SocialCommands {
  SCOUT = 'scout',
  RELOCATE = 'relocate',
}

export const commands: Record<SocialCommands, CommandDefinition> = {
  [SocialCommands.SCOUT]: {
    id: SocialCommands.SCOUT,
    text: 'розвідка',
    cooldownMs: 1000 * 60 * 5
  },
  [SocialCommands.RELOCATE]: {
    id: SocialCommands.RELOCATE,
    text: 'пересунутись',
    cooldownMs: 0,
  },
};
