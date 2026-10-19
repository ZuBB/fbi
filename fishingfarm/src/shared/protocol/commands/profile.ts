import { BotsMessageType } from '../bots-message-type.js';
import type { CommandDefinition } from './command-definition.js';
import { accepted, CommandOutcome } from './command-outcome.js';

export enum ProfileCommands {
  PROFILE = 'profile',
  BUFFS_ALL = 'buffs-all',
}

export const commands: Record<ProfileCommands, CommandDefinition> = {
  [ProfileCommands.PROFILE]: {
    id: ProfileCommands.PROFILE,
    text: 'профіль',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.PROFILE]: accepted(CommandOutcome.Answered),
    },
  },
  [ProfileCommands.BUFFS_ALL]: {
    id: ProfileCommands.BUFFS_ALL,
    text: 'бафивсе',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.BUFFS_SUMMARY]: accepted(CommandOutcome.Answered),
    },
  },
};
