import { SECONDS_PER_MINUTE } from '../../constants/time.js';
import { BotsMessageType } from '../bots-message-type.js';
import { CommandDefinition } from './command-definition.js';
import { accepted, CommandOutcome, refused } from './command-outcome.js';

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
    replies: {
      [BotsMessageType.INTELLIGENCE_RESULT]: accepted(CommandOutcome.Scouted),
      [BotsMessageType.INTELLIGENCE_NOT_READY]: refused(
        CommandOutcome.ScoutNotReady,
      ),
    },
  },
  [SocialCommands.RELOCATE]: {
    id: SocialCommands.RELOCATE,
    text: 'пересунутись',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.REPOSITION]: accepted(CommandOutcome.Relocated),
      [BotsMessageType.NO_SCOUTED_POSITION]: refused(
        CommandOutcome.NoScoutedPosition,
      ),
      [BotsMessageType.ACTION_REQUIRES_SAILING]: refused(
        CommandOutcome.NotAtSea,
      ),
    },
  },
};
