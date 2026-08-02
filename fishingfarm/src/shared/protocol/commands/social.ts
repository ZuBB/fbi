import { SECONDS_PER_MINUTE } from '../../constants/time.js';
import { CommandDefinition } from './command-definition.js';

const DEFAULT_COMMAND_COOLDOWN_MINUTES = 5;

export enum SocialCommands {
  SCOUT = 'scout',
  RELOCATE = 'relocate',
}

export const commands: Record<SocialCommands, CommandDefinition> = {
  [SocialCommands.SCOUT]: {
    id: SocialCommands.SCOUT,
    text: 'розвідка',
    cooldownSeconds: DEFAULT_COMMAND_COOLDOWN_MINUTES * SECONDS_PER_MINUTE,
  },
  [SocialCommands.RELOCATE]: {
    id: SocialCommands.RELOCATE,
    text: 'пересунутись',
    cooldownSeconds: 0,
  },
};
