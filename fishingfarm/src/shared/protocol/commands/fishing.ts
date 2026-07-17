import { CommandDefinition } from "./command-definition.js";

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
    cooldownSeconds: 5 * 60,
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
