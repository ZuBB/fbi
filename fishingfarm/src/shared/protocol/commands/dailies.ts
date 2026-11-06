import { BotsMessageType } from '../bots-message-type.js';
import type { CommandDefinition } from './command-definition.js';
import { accepted, CommandOutcome } from './command-outcome.js';

// Once a game day each. A reply saying it was already done today counts as
// done, so these never refuse.
export enum DailiesCommands {
  BONUS = 'daily-bonus',
  WISH = 'wish',
  // Lists today's offers; with an offer's number as its argument, takes it.
  QUEST = 'daily-quest',
}

export const commands: Record<DailiesCommands, CommandDefinition> = {
  [DailiesCommands.BONUS]: {
    id: DailiesCommands.BONUS,
    text: 'бонус',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.DAILY_BONUS]: accepted(CommandOutcome.Claimed),
      [BotsMessageType.DAILY_BONUS_ALREADY_CLAIMED]: accepted(
        CommandOutcome.AlreadyDone,
      ),
    },
  },
  [DailiesCommands.WISH]: {
    id: DailiesCommands.WISH,
    text: '!бажання',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.WISH_MADE]: accepted(CommandOutcome.Claimed),
      [BotsMessageType.WISH_ALREADY_MADE]: accepted(CommandOutcome.AlreadyDone),
    },
  },
  [DailiesCommands.QUEST]: {
    id: DailiesCommands.QUEST,
    text: 'дейлі',
    cooldownSeconds: 0,
    // The offers used to be posted without an addressee; now they name the
    // asker. Both are matched.
    broadcastReply: true,
    replies: {
      [BotsMessageType.DAILY_QUEST_OPTIONS]: accepted(CommandOutcome.Offered),
      [BotsMessageType.DAILY_QUEST_CONFIRMED]: accepted(CommandOutcome.Taken),
      [BotsMessageType.DAILY_QUEST_STATUS]: accepted(CommandOutcome.Taken),
      [BotsMessageType.DAILY_QUEST_ALREADY_COMPLETED]: accepted(
        CommandOutcome.AlreadyDone,
      ),
    },
  },
};
