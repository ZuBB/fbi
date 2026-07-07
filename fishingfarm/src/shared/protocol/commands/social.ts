import { CommandDefinition } from './command-definition.js'

export enum SocialCommands {
  SCOUT = 'scout',
}

export const commands: Record<SocialCommands, CommandDefinition> = {
  [SocialCommands.SCOUT]: {
    id: SocialCommands.SCOUT,
    text: 'розвідка',
    cooldownMs: 1000 * 60 * 5
  },
};
