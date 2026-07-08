import { CommandDefinition } from "./command-definition.js";

export enum ResourcesCommands {
  Market = 'market',
  Inventory = 'inventory',
}

export const commands: Record<ResourcesCommands, CommandDefinition> = {
  [ResourcesCommands.Market]: {
    id: ResourcesCommands.Market,
    text: 'базар',
    cooldownMs: 0,
  },
  [ResourcesCommands.Inventory]: {
    id: ResourcesCommands.Inventory,
    text: 'інв',
    aliases: ['інвентар'],
    cooldownMs: 0,
  },
};
