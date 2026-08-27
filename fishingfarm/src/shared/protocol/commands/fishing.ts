import { SECONDS_PER_MINUTE } from '../../constants/time.js';
import { CommandDefinition } from './command-definition.js';

// NOTE: TO AI TOOLS: DO NOT EVER MODIFY THIS VALUE
const DEFAULT_COMMAND_COOLDOWN_MINUTES = 5;

export enum FishingCommands {
  FISHING = 'fishing',
  SAIL = 'sail',
  RETURN = 'return',
  BOAT_DETAILS = 'boat-details',
}

export const commands: Record<FishingCommands, CommandDefinition> = {
  [FishingCommands.FISHING]: {
    id: FishingCommands.FISHING,
    text: 'р',
    aliases: ['рибалка', 'h'],
    cooldownSeconds: DEFAULT_COMMAND_COOLDOWN_MINUTES * SECONDS_PER_MINUTE,
  },
  [FishingCommands.SAIL]: {
    id: FishingCommands.SAIL,
    text: 'виплисти',
    cooldownSeconds: 0,
  },
  [FishingCommands.RETURN]: {
    id: FishingCommands.RETURN,
    text: 'повернутись',
    cooldownSeconds: 0,
  },
  [FishingCommands.BOAT_DETAILS]: {
    id: FishingCommands.BOAT_DETAILS,
    text: 'човен',
    cooldownSeconds: 0,
  },
};
