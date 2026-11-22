import { BotsMessageType } from '../bots-message-type.js';
import type { CommandDefinition } from './command-definition.js';
import { accepted, CommandOutcome } from './command-outcome.js';

export enum ProfileCommands {
  PROFILE = 'profile',
  BUFFS_ALL = 'buffs-all',
  ACHIEVEMENTS = 'achievements',
  AQUARIUM = 'aquarium',
  BALANCE = 'balance',
  // What the next level needs; with all of it on hand, it buys the level.
  LEVEL = 'level',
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
  // From level 10: '📊 @p, рівень 11 потребує: XP: 50,209/58,000 | 💎Кристал
  // Джунглів: 0/3❌', the XP part only while it is short. With the XP and the
  // goods on hand it spends the goods and raises the level instead:
  // '🎉 @p підвищив рівень до 12! «Дослідник» | Витрачено: …'. Answered
  // without '!', 2026-11-19.
  [ProfileCommands.LEVEL]: {
    id: ProfileCommands.LEVEL,
    text: 'рівень',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.LEVEL_GOODS]: accepted(CommandOutcome.Answered),
      [BotsMessageType.PLAYER_LEVELED_UP]: accepted(CommandOutcome.LevelledUp),
    },
  },
};
