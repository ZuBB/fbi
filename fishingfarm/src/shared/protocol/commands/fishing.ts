import { CommandDefinition } from "./command-definition.js";

export enum FishingCommands {
  FISHING = 'fishing',
}

export const commands: Record<FishingCommands, CommandDefinition> = {
  [FishingCommands.FISHING]: {
    id: FishingCommands.FISHING,
    text: 'р',
    aliases: ['рибалка', 'h'],
    cooldownMs: 1000 * 60 * 5,
  },
};