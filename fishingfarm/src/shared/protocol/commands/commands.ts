import { CommandDefinition } from './command-definition.js';

import { ResourcesCommands } from './resources.js';
import { OthersCommands } from './others.js';

import { commands as othersCommands } from './others.js';
import { commands as resourcesCommands } from './resources.js';

export type Commands = ResourcesCommands | OthersCommands;

export const commands= {
  ...othersCommands,
  ...resourcesCommands,
} satisfies Record<Commands, CommandDefinition>;