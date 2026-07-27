import type { CommandDefinition } from './command-definition.js';

export enum FarmingCommands {
  PLANT = 'plant',
  HARVEST = 'harvest',
  GARDEN = 'kitchen-garden',
}

export const commands: Record<FarmingCommands, CommandDefinition> = {
  [FarmingCommands.PLANT]: {
    id: FarmingCommands.PLANT,
    text: 'посадити',
    cooldownSeconds: 0,
  },
  [FarmingCommands.HARVEST]: {
    id: FarmingCommands.HARVEST,
    text: 'врожай',
    cooldownSeconds: 0,
  },
  [FarmingCommands.GARDEN]: {
    id: FarmingCommands.GARDEN,
    text: 'грядка',
    cooldownSeconds: 0,
  },
};
