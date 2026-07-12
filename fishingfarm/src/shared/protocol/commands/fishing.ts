import { CommandDefinition } from "./command-definition.js";

export enum FishingCommands {
  FISHING = 'fishing',
  SAIL = 'sail',
  RETURN = 'return',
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
};
