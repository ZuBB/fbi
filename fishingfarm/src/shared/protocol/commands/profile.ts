import type { CommandDefinition } from './command-definition.js';

export enum ProfileCommands {
  PROFILE = 'profile',
  BUFFS_ALL = 'buffs-all',
}

export const commands: Record<ProfileCommands, CommandDefinition> = {
  [ProfileCommands.PROFILE]: {
    id: ProfileCommands.PROFILE,
    text: 'профіль',
    cooldownSeconds: 0,
  },
  [ProfileCommands.BUFFS_ALL]: {
    id: ProfileCommands.BUFFS_ALL,
    text: 'бафивсе',
    cooldownSeconds: 0,
  },
};
