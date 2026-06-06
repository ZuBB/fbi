import { CommandDefinition } from "./command-definition.js";

export enum ResourcesCommands {
  Market = 'market',
}

export const commands: Record<ResourcesCommands, CommandDefinition> = {
  [ResourcesCommands.Market]: {
    id: ResourcesCommands.Market,
    text: 'базар',
    cooldownMs: 0,
  },
};