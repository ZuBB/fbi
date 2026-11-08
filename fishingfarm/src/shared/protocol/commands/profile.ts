import { BotsMessageType } from '../bots-message-type.js';
import type { CommandDefinition } from './command-definition.js';
import { accepted, CommandOutcome } from './command-outcome.js';

export enum ProfileCommands {
  PROFILE = 'profile',
  BUFFS_ALL = 'buffs-all',
  ACHIEVEMENTS = 'achievements',
  AQUARIUM = 'aquarium',
  BALANCE = 'balance',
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
  [ProfileCommands.ACHIEVEMENTS]: {
    id: ProfileCommands.ACHIEVEMENTS,
    text: 'досягнення',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.ACHIEVEMENTS_LIST]: accepted(CommandOutcome.Answered),
    },
  },
  // The reply settles on the summary; its numbered parts follow without an
  // addressee and are joined to it by the processor.
  [ProfileCommands.AQUARIUM]: {
    id: ProfileCommands.AQUARIUM,
    text: 'акваріум',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.AQUARIUM]: accepted(CommandOutcome.Answered),
    },
  },
  [ProfileCommands.BALANCE]: {
    id: ProfileCommands.BALANCE,
    text: 'баланс',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.FUR_BALANCE]: accepted(CommandOutcome.Answered),
    },
  },
};
