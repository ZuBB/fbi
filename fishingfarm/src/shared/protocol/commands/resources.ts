import { CommandDefinition } from './command-definition.js';

export enum ResourcesCommands {
  Market = 'market',
  Inventory = 'inventory',
}

export const commands: Record<ResourcesCommands, CommandDefinition> = {
  [ResourcesCommands.Market]: {
    id: ResourcesCommands.Market,
    text: 'базар',
    cooldownSeconds: 0,
  },
  [ResourcesCommands.Inventory]: {
    id: ResourcesCommands.Inventory,
    text: 'інв',
    aliases: ['інвентар'],
    cooldownSeconds: 0,
  },
};
